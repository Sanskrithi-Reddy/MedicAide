package com.medicaide.controller;

import com.medicaide.model.User;
import com.medicaide.model.Visit;
import com.medicaide.repo.AppointmentRepository;
import com.medicaide.repo.UserRepository;
import com.medicaide.repo.VisitRepository;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/visits")
public class VisitController {

    record VisitRequest(String patientUid, String dx, String med, String note, String time) {}

    private final VisitRepository visits;
    private final AppointmentRepository appts;
    private final UserRepository users;

    public VisitController(VisitRepository visits, AppointmentRepository appts, UserRepository users) {
        this.visits = visits;
        this.appts = appts;
        this.users = users;
    }

    // A patient sees their own diagnoses and prescriptions.
    // A verified doctor sees the ones they wrote. Oldest first.
    @GetMapping
    public List<Visit> mine(@RequestAttribute("user") User user) {

        List<Visit> list = new ArrayList<>();

        if ("patient".equals(user.role)) {
            list.addAll(visits.findByPatientUid(user.uid));
        } else if ("doctor".equals(user.role) && user.verified) {
            list.addAll(visits.findByDoctorUid(user.uid));
        }

        list.sort(Comparator.comparing(v -> v.createdAt));
        return list;
    }

    // A doctor writes a diagnosis and prescription for a patient who has booked with them
    @PostMapping
    public ResponseEntity<?> add(@RequestAttribute("user") User user, @RequestBody VisitRequest r) {

        if (!"doctor".equals(user.role) || !user.verified) {
            return Api.error(403, "Only verified doctors can add a prescription.");
        }

        User patient = r.patientUid() == null ? null : users.findById(r.patientUid()).orElse(null);

        if (patient == null || !"patient".equals(patient.role)) {
            return Api.error(400, "Please choose a patient.");
        }
        if (!appts.existsByDoctorUidAndPatientUid(user.uid, patient.uid)) {
            return Api.error(403, "You can only add a prescription for a patient who has booked with you.");
        }
        if (r.dx() == null || r.dx().isBlank() || r.dx().length() > 2000) {
            return Api.error(400, "Please enter the diagnosis (up to 2000 characters).");
        }
        if (r.med() == null || r.med().isBlank() || r.med().length() > 500) {
            return Api.error(400, "Please enter the medicine (up to 500 characters).");
        }
        if (r.note() != null && r.note().length() > 500) {
            return Api.error(400, "Instructions can be up to 500 characters.");
        }
        if (r.time() == null || !r.time().matches("\\d{2}:\\d{2}")) {
            return Api.error(400, "Please choose a reminder time.");
        }

        Visit v = new Visit();
        v.patientUid = patient.uid;
        v.patient = patient.name;
        v.doctorUid = user.uid;
        v.doctor = Api.withDr(user.name);
        v.date = LocalDate.now().toString();
        v.dx = r.dx().trim();
        v.med = r.med().trim();
        v.note = r.note() == null ? "" : r.note().trim();
        v.time = r.time();

        return ResponseEntity.status(201).body(visits.save(v));
    }
}
