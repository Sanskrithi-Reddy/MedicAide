package com.medicaide.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

// A diagnosis and prescription written by a doctor for a patient
@Entity
@Table(name = "visits")
public class Visit {

    @Id
    public String id = UUID.randomUUID().toString();

    public String patientUid;
    public String patient;       // patient's name
    public String doctorUid;
    public String doctor;        // doctor's name

    @Column(name = "visit_date")
    public String date;          // like 2026-12-04

    @Column(length = 2000)
    public String dx;            // diagnosis

    @Column(length = 500)
    public String med;           // medicine

    @Column(length = 500)
    public String note;          // instructions

    @Column(name = "remind_time")
    public String time;          // daily reminder time, like 21:00

    public Instant createdAt = Instant.now();
}
