package com.medicaide.controller;

import com.medicaide.model.User;
import com.medicaide.repo.UserRepository;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin")
public class AdminController {

    record VerifyRequest(boolean verified) {}

    private final UserRepository users;

    public AdminController(UserRepository users) {
        this.users = users;
    }

    @GetMapping("/doctors")
    public ResponseEntity<?> doctors(@RequestAttribute("user") User user) {

        if (!"admin".equals(user.role)) {
            return Api.error(403, "Administrators only.");
        }

        List<Map<String, Object>> list = new ArrayList<>();
        for (User d : users.findByRole("doctor")) {
            list.add(Api.userJson(d));
        }
        return ResponseEntity.ok(list);
    }

    // Verify a doctor (and give them the next free doctor ID) or remove verification
    @PutMapping("/doctors/{uid}/verification")
    public ResponseEntity<?> verify(@RequestAttribute("user") User user, @PathVariable String uid,
                                    @RequestBody VerifyRequest r) {

        if (!"admin".equals(user.role)) {
            return Api.error(403, "Administrators only.");
        }

        User doctor = users.findById(uid).filter(u -> "doctor".equals(u.role)).orElse(null);

        if (doctor == null) {
            return Api.error(404, "Doctor not found.");
        }

        if (r.verified() && doctor.doctorId == null) {
            Integer highest = users.maxDoctorId();
            doctor.doctorId = (highest == null ? 0 : highest) + 1;
        }

        doctor.verified = r.verified();
        users.save(doctor);

        return ResponseEntity.ok(Api.userJson(doctor));
    }
}
