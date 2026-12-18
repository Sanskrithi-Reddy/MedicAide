package com.medicaide.model;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.Instant;
import java.util.UUID;

// The unique constraint stops two patients booking the same doctor, date and time
@Entity
@Table(name = "appointments",
       uniqueConstraints = @UniqueConstraint(columnNames = {"doctor_uid", "appt_date", "appt_time"}))
public class Appointment {

    @Id
    public String id = UUID.randomUUID().toString();

    public String patientUid;
    public String patientName;

    @Column(name = "doctor_uid")
    public String doctorUid;
    public int doctorId;
    public String doctorName;

    @Column(name = "appt_date")
    public String date;          // like 2026-12-04

    @Column(name = "appt_time")
    public String time;          // like 10:30

    public String status = "booked";
    public Instant createdAt = Instant.now();

    // the pages read the doctor's name as "doctor" as well
    @JsonProperty("doctor")
    public String doctorAlias() {
        return doctorName;
    }
}
