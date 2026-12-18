package com.medicaide.controller;

import com.medicaide.model.User;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;

// Small helpers shared by the controllers
public final class Api {

    private Api() {}

    public static ResponseEntity<Map<String, Object>> error(int status, String message) {
        return ResponseEntity.status(status).body(Map.of("error", message));
    }

    // "10:30,11:00" -> ["10:30", "11:00"]
    public static List<String> toList(String text) {
        if (text == null || text.isBlank()) {
            return new ArrayList<>();
        }
        return new ArrayList<>(Arrays.asList(text.split(",")));
    }

    // "1,2,3" -> [1, 2, 3], or null if nothing was saved yet
    public static List<Integer> toIntList(String text) {
        List<String> parts = toList(text);
        if (parts.isEmpty()) {
            return null;
        }
        List<Integer> numbers = new ArrayList<>();
        for (String p : parts) {
            numbers.add(Integer.parseInt(p.trim()));
        }
        return numbers;
    }

    public static String withDr(String name) {
        String n = name == null ? "" : name.trim();
        return n.matches("(?i)^dr\\.?\\s.*") ? n : "Dr. " + n;
    }

    // What the website receives about a user (never the password)
    public static Map<String, Object> userJson(User u) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("uid", u.uid);
        m.put("name", u.name);
        m.put("email", u.email);
        m.put("role", u.role);
        m.put("licence", u.licence);
        m.put("verified", u.verified);
        m.put("doctorId", u.doctorId);
        m.put("spec", u.spec);
        m.put("loc", u.loc);
        m.put("days", toIntList(u.days));
        m.put("slots", toList(u.slots));
        return m;
    }
}
