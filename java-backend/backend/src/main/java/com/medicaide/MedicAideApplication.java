package com.medicaide;

import com.medicaide.model.User;
import com.medicaide.repo.UserRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

@SpringBootApplication
public class MedicAideApplication {

    public static void main(String[] args) {
        SpringApplication.run(MedicAideApplication.class, args);
    }

    @Bean
    public BCryptPasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    // Creates the administrator account the first time the server starts
    @Bean
    CommandLineRunner createAdmin(UserRepository users, BCryptPasswordEncoder encoder,
                                  @Value("${app.admin.email}") String email,
                                  @Value("${app.admin.password}") String password) {
        return args -> {
            if (password == null || password.length() < 8) {
                System.out.println("No admin account created. Set ADMIN_PASSWORD (8+ characters) to create one.");
                return;
            }
            if (users.findByEmailIgnoreCase(email).isEmpty()) {
                User admin = new User();
                admin.name = "Administrator";
                admin.email = email.toLowerCase();
                admin.passwordHash = encoder.encode(password);
                admin.role = "admin";
                admin.verified = true;
                users.save(admin);
                System.out.println("Admin account created: " + admin.email);
            }
        };
    }
}
