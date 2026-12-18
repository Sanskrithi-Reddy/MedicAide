package com.medicaide.controller;

import com.medicaide.model.User;
import com.medicaide.repo.UserRepository;
import com.medicaide.security.JwtUtil;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    record RegisterRequest(String name, String email, String password, String role, String licence) {}
    record LoginRequest(String email, String password) {}

    private final UserRepository users;
    private final BCryptPasswordEncoder encoder;
    private final JwtUtil jwt;

    public AuthController(UserRepository users, BCryptPasswordEncoder encoder, JwtUtil jwt) {
        this.users = users;
        this.encoder = encoder;
        this.jwt = jwt;
    }

    private ResponseEntity<?> session(User user) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("token", jwt.create(user.uid));
        body.put("user", Api.userJson(user));
        return ResponseEntity.ok(body);
    }

    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody RegisterRequest r) {

        String email = r.email() == null ? "" : r.email().trim().toLowerCase();
        String role = r.role() == null ? "" : r.role();

        if (r.name() == null || r.name().isBlank() || r.name().length() > 100) {
            return Api.error(400, "Please enter your full name.");
        }
        if (!email.matches("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$")) {
            return Api.error(400, "Please enter a valid email address.");
        }
        if (r.password() == null || r.password().length() < 6) {
            return Api.error(400, "Password must contain at least 6 characters.");
        }
        if (!role.equals("patient") && !role.equals("doctor")) {
            return Api.error(400, "Invalid role.");
        }
        if (role.equals("doctor") && (r.licence() == null || r.licence().isBlank() || r.licence().length() > 50)) {
            return Api.error(400, "Please enter your medical licence number.");
        }
        if (users.findByEmailIgnoreCase(email).isPresent()) {
            return Api.error(409, "This email is already registered. Please log in.");
        }

        User user = new User();
        user.name = r.name().trim();
        user.email = email;
        user.passwordHash = encoder.encode(r.password());
        user.role = role;
        user.verified = false;                    // only an administrator can verify a doctor
        user.licence = role.equals("doctor") ? r.licence().trim() : null;

        try {
            users.save(user);
        } catch (DataIntegrityViolationException e) {
            return Api.error(409, "This email is already registered. Please log in.");
        }

        return session(user);
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody LoginRequest r) {

        String email = r.email() == null ? "" : r.email().trim();
        User user = users.findByEmailIgnoreCase(email).orElse(null);

        if (user == null || r.password() == null || !encoder.matches(r.password(), user.passwordHash)) {
            return Api.error(401, "Incorrect email or password.");
        }

        return session(user);
    }
}
