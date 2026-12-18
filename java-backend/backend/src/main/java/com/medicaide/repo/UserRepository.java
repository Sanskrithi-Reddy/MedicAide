package com.medicaide.repo;

import com.medicaide.model.User;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface UserRepository extends JpaRepository<User, String> {

    Optional<User> findByEmailIgnoreCase(String email);

    List<User> findByRole(String role);

    List<User> findByRoleAndVerifiedTrueAndDoctorIdNotNull(String role);

    @Query("select max(u.doctorId) from User u")
    Integer maxDoctorId();
}
