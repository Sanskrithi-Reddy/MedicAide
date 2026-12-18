package com.medicaide.security;

import com.medicaide.model.User;
import com.medicaide.repo.UserRepository;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

// Runs before every /api request (except login and register).
// It finds the logged-in user from the token and hands it to the controller.
@Component
public class AuthInterceptor implements HandlerInterceptor {

    private final JwtUtil jwt;
    private final UserRepository users;

    public AuthInterceptor(JwtUtil jwt, UserRepository users) {
        this.jwt = jwt;
        this.users = users;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler)
            throws Exception {

        if ("OPTIONS".equals(request.getMethod())) {
            return true;
        }

        String header = request.getHeader("Authorization");
        String uid = (header != null && header.startsWith("Bearer ")) ? jwt.read(header.substring(7)) : null;
        User user = (uid == null) ? null : users.findById(uid).orElse(null);

        if (user == null) {
            response.setStatus(401);
            response.setContentType("application/json");
            response.getWriter().write("{\"error\":\"Please log in again.\"}");
            return false;
        }

        request.setAttribute("user", user);
        return true;
    }
}
