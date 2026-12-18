package com.medicaide.repo;

import com.medicaide.model.Appointment;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AppointmentRepository extends JpaRepository<Appointment, String> {

    List<Appointment> findByPatientUid(String patientUid);

    List<Appointment> findByDoctorUid(String doctorUid);

    Optional<Appointment> findByDoctorUidAndDateAndTime(String doctorUid, String date, String time);

    boolean existsByDoctorUidAndPatientUid(String doctorUid, String patientUid);
}
