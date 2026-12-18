package com.medicaide.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "users")
public class User {

    @Id
    public String uid = UUID.randomUUID().toString();

    public String name;

    @Column(unique = true, nullable = false)
    public String email;

    @JsonIgnore
    public String passwordHash;

    public String role;          // "patient", "doctor" or "admin"
    public String licence;       // doctors only
    public boolean verified;     // set by the administrator
    public Integer doctorId;     // whole number given by the administrator

    // doctor profile (what patients search)
    public String spec;
    public String loc;
    public String days;          // working days as text, e.g. "1,2,3,4,5" (0 = Sunday)
    public String slots;         // time slots as text, e.g. "10:30,11:00"

    public Instant createdAt = Instant.now();
}
