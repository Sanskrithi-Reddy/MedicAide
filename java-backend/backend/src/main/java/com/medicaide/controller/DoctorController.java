package com.medicaide.controller;

import com.medicaide.model.User;
import com.medicaide.repo.UserRepository;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class DoctorController {

    record ProfileRequest(String spec, String loc, List<Integer> days, List<String> slots) {}

    private static final Set<String> SPECIALTIES =
            Set.of("Cardiology", "Dermatology", "General medicine", "Pediatrics");

    private final UserRepository users;

    public DoctorController(UserRepository users) {
        this.users = users;
    }

    // The logged-in user's own details
    @GetMapping("/me")
    public Map<String, Object> me(@RequestAttribute("user") User user) {
        return Api.userJson(user);
    }

    // Verified doctors with a saved profile (what patients search)
    @GetMapping("/doctors")
    public List<Map<String, Object>> doctors() {

        List<Map<String, Object>> list = new ArrayList<>();

        for (User d : users.findByRoleAndVerifiedTrueAndDoctorIdNotNull("doctor")) {

            if (d.spec == null || d.spec.isBlank() || d.slots == null || d.slots.isBlank()) {
                continue;   // has not saved a profile yet
            }

            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", d.doctorId);
            m.put("uid", d.uid);
            m.put("name", Api.withDr(d.name));
            m.put("spec", d.spec);
            m.put("loc", d.loc);
            m.put("days", Api.toIntList(d.days));
            m.put("slots", Api.toList(d.slots));
            list.add(m);
        }

        return list;
    }

    // A doctor saves their specialty, location and availability
    @PutMapping("/doctors/me")
    public ResponseEntity<?> saveProfile(@RequestAttribute("user") User user, @RequestBody ProfileRequest r) {

        if (!"doctor".equals(user.role)) {
            return Api.error(403, "Only doctors can save a doctor profile.");
        }
        if (r.spec() == null || !SPECIALTIES.contains(r.spec())) {
            return Api.error(400, "Please choose a specialty.");
        }
        if (r.loc() == null || r.loc().isBlank() || r.loc().length() > 100) {
            return Api.error(400, "Please enter your clinic location.");
        }
        if (r.days() == null || r.days().isEmpty() || r.slots() == null || r.slots().isEmpty()) {
            return Api.error(400, "Choose at least one working day and one time slot.");
        }
        for (Integer day : r.days()) {
            if (day == null || day < 0 || day > 6) {
                return Api.error(400, "Invalid working day.");
            }
        }
        for (String slot : r.slots()) {
            if (slot == null || !slot.matches("\\d{2}:\\d{2}")) {
                return Api.error(400, "Invalid time slot.");
            }
        }

        user.spec = r.spec();
        user.loc = r.loc().trim();
        user.days = String.join(",", r.days().stream().map(String::valueOf).toList());
        user.slots = String.join(",", r.slots());
        users.save(user);

        return ResponseEntity.ok(Api.userJson(user));
    }
}
