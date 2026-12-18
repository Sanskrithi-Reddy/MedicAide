package com.medicaide.controller;

import com.medicaide.model.Appointment;
import com.medicaide.model.User;
import com.medicaide.repo.AppointmentRepository;
import com.medicaide.repo.UserRepository;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Map;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/appointments")
public class AppointmentController {

    record BookRequest(String doctorUid, String date, String time) {}
    record MoveRequest(String date, String time) {}

    private final AppointmentRepository appts;
    private final UserRepository users;

    public AppointmentController(AppointmentRepository appts, UserRepository users) {
        this.appts = appts;
        this.users = users;
    }

    // A patient sees their own appointments, a verified doctor sees theirs
    @GetMapping
    public List<Appointment> mine(@RequestAttribute("user") User user) {
        if ("patient".equals(user.role)) {
            return appts.findByPatientUid(user.uid);
        }
        if ("doctor".equals(user.role) && user.verified) {
            return appts.findByDoctorUid(user.uid);
        }
        return List.of();
    }

    // Returns a problem message, or null if the doctor offers this date and time
    private String checkSlot(User doctor, String date, String time) {

        if (doctor == null || !"doctor".equals(doctor.role) || !doctor.verified || doctor.doctorId == null) {
            return "This doctor is not available for booking.";
        }
        if (date == null || !date.matches("\\d{4}-\\d{2}-\\d{2}") || time == null || !time.matches("\\d{2}:\\d{2}")) {
            return "Please choose a valid date and time.";
        }

        LocalDate day;
        try {
            day = LocalDate.parse(date);
        } catch (DateTimeParseException e) {
            return "Please choose a valid date and time.";
        }

        if (day.isBefore(LocalDate.now())) {
            return "Please choose a future date.";
        }
        if (!Api.toList(doctor.slots).contains(time)) {
            return "This doctor does not offer that time.";
        }

        // Java: Monday = 1 ... Sunday = 7. The website uses Sunday = 0.
        List<String> days = Api.toList(doctor.days);
        if (!days.isEmpty() && !days.contains(String.valueOf(day.getDayOfWeek().getValue() % 7))) {
            return "This doctor does not work on that day.";
        }

        return null;
    }

    @PostMapping
    public ResponseEntity<?> book(@RequestAttribute("user") User user, @RequestBody BookRequest r) {

        if (!"patient".equals(user.role)) {
            return Api.error(403, "Only patients can book appointments.");
        }

        User doctor = r.doctorUid() == null ? null : users.findById(r.doctorUid()).orElse(null);
        String problem = checkSlot(doctor, r.date(), r.time());

        if (problem != null) {
            return Api.error(400, problem);
        }
        if (appts.findByDoctorUidAndDateAndTime(doctor.uid, r.date(), r.time()).isPresent()) {
            return Api.error(409, "This time slot is already booked.");
        }

        Appointment a = new Appointment();
        a.patientUid = user.uid;
        a.patientName = user.name;
        a.doctorUid = doctor.uid;
        a.doctorId = doctor.doctorId;
        a.doctorName = Api.withDr(doctor.name);
        a.date = r.date();
        a.time = r.time();

        try {
            return ResponseEntity.status(201).body(appts.save(a));
        } catch (DataIntegrityViolationException e) {
            return Api.error(409, "This time slot is already booked.");   // two people booked at once
        }
    }

    // Reschedule: change the date and time of one of your own appointments
    @PatchMapping("/{id}")
    public ResponseEntity<?> move(@RequestAttribute("user") User user, @PathVariable String id,
                                  @RequestBody MoveRequest r) {

        Appointment a = appts.findById(id).orElse(null);

        if (a == null || !a.patientUid.equals(user.uid)) {
            return Api.error(404, "Appointment not found.");
        }

        User doctor = users.findById(a.doctorUid).orElse(null);
        String problem = checkSlot(doctor, r.date(), r.time());

        if (problem != null) {
            return Api.error(400, problem);
        }

        Appointment taken = appts.findByDoctorUidAndDateAndTime(a.doctorUid, r.date(), r.time()).orElse(null);

        if (taken != null && !taken.id.equals(a.id)) {
            return Api.error(409, "This time slot is already booked.");
        }

        a.date = r.date();
        a.time = r.time();

        try {
            return ResponseEntity.ok(appts.save(a));
        } catch (DataIntegrityViolationException e) {
            return Api.error(409, "This time slot is already booked.");
        }
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> cancel(@RequestAttribute("user") User user, @PathVariable String id) {

        Appointment a = appts.findById(id).orElse(null);

        if (a == null || !a.patientUid.equals(user.uid)) {
            return Api.error(404, "Appointment not found.");
        }

        appts.delete(a);
        return ResponseEntity.ok(Map.of("ok", true));
    }
}
