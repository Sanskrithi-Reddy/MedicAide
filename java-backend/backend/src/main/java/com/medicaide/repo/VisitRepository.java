package com.medicaide.repo;

import com.medicaide.model.Visit;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface VisitRepository extends JpaRepository<Visit, String> {

    List<Visit> findByPatientUid(String patientUid);

    List<Visit> findByDoctorUid(String doctorUid);
}
