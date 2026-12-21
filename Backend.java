// Backend.java
// The whole MedicAide backend in ONE file. It needs nothing except Java 11 or newer.
//
// How to run (in a terminal, in the folder that contains this file):
//     set ADMIN_PASSWORD=choose-a-long-password
//     java Backend.java
//
// Your data is saved in a file called data.json next to this file.

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import javax.crypto.Mac;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;

public class Backend {

    // ---------------------------------------------------------
    // SETTINGS
    // ---------------------------------------------------------

    static final int PORT = Integer.parseInt(env("PORT", "8080"));
    static final Path DATA_FILE = Paths.get("data.json");

    // Websites allowed to talk to this server (comma separated, set CORS_ORIGINS to change)
    static final List<String> ALLOWED_ORIGINS = Arrays.asList(env("CORS_ORIGINS",
            "http://localhost:5500,http://127.0.0.1:5500,https://medicaide.netlify.app").split(","));

    static final List<String> SPECIALTIES =
            Arrays.asList("Cardiology", "Dermatology", "General medicine", "Pediatrics");

    // Everything is stored in this one map, which is saved to data.json.
    // It holds four things: "users", "appointments", "visits" and "secret".
    static Map<String, Object> data;
    static byte[] secret;

    static String env(String name, String fallback) {
        String value = System.getenv(name);
        return (value == null || value.isEmpty()) ? fallback : value;
    }

    // A problem we want to report to the website, like "This time slot is already booked."
    static class ApiError extends RuntimeException {
        final int status;
        ApiError(int status, String message) {
            super(message);
            this.status = status;
        }
    }

    // ---------------------------------------------------------
    // START
    // ---------------------------------------------------------

    public static void main(String[] args) throws Exception {

        loadData();
        createAdmin();

        HttpServer server = HttpServer.create(new InetSocketAddress(PORT), 0);
        server.createContext("/api/", Backend::handle);
        server.start();   // requests are handled one at a time, so no locking is needed

        System.out.println("MedicAide backend is running on http://localhost:" + PORT);
        System.out.println("Check it: http://localhost:" + PORT + "/api/health");
    }

    // ---------------------------------------------------------
    // DATA (load and save data.json)
    // ---------------------------------------------------------

    @SuppressWarnings("unchecked")
    static void loadData() throws IOException {

        if (Files.exists(DATA_FILE)) {
            data = (Map<String, Object>) Json.parse(Files.readString(DATA_FILE, StandardCharsets.UTF_8));
        } else {
            data = new LinkedHashMap<>();
        }

        for (String table : new String[]{"users", "appointments", "visits", "records"}) {
            if (!(data.get(table) instanceof List)) {
                data.put(table, new ArrayList<Object>());
            }
        }

        // The secret signs login tokens. It is created once and kept in data.json.
        String fromEnv = System.getenv("JWT_SECRET");
        if (fromEnv != null && fromEnv.length() >= 16) {
            secret = fromEnv.getBytes(StandardCharsets.UTF_8);
        } else {
            if (!(data.get("secret") instanceof String)) {
                data.put("secret", randomText(32));
                save();
            }
            secret = ((String) data.get("secret")).getBytes(StandardCharsets.UTF_8);
        }
    }

    static void save() {
        try {
            Path temp = Paths.get("data.json.tmp");
            Files.writeString(temp, Json.write(data), StandardCharsets.UTF_8);
            Files.move(temp, DATA_FILE, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException e) {
            throw new RuntimeException("Could not save data.json", e);
        }
    }

    @SuppressWarnings("unchecked")
    static List<Map<String, Object>> table(String name) {
        return (List<Map<String, Object>>) (List<?>) data.get(name);
    }

    // Creates the administrator account the first time, if ADMIN_PASSWORD is set
    static void createAdmin() {

        String email = env("ADMIN_EMAIL", "admin@medicaide.local").toLowerCase();
        String password = env("ADMIN_PASSWORD", "");

        if (password.length() < 8) {
            System.out.println("No admin account created. Set ADMIN_PASSWORD (8+ characters) to create one.");
            return;
        }

        if (findUserByEmail(email) == null) {
            Map<String, Object> admin = newUser("Administrator", email, password, "admin");
            admin.put("verified", true);
            table("users").add(admin);
            save();
            System.out.println("Admin account created: " + email);
        }
    }

    static Map<String, Object> newUser(String name, String email, String password, String role) {
        Map<String, Object> user = new LinkedHashMap<>();
        user.put("uid", java.util.UUID.randomUUID().toString());
        user.put("name", name);
        user.put("email", email);
        user.put("passwordHash", hashPassword(password));
        user.put("role", role);
        user.put("licence", null);
        user.put("verified", false);
        user.put("doctorId", null);
        user.put("spec", null);
        user.put("loc", null);
        user.put("days", null);
        user.put("slots", new ArrayList<Object>());
        user.put("createdAt", java.time.Instant.now().toString());
        return user;
    }

    static Map<String, Object> findUserByEmail(String email) {
        for (Map<String, Object> u : table("users")) {
            if (email.equalsIgnoreCase(str(u, "email"))) {
                return u;
            }
        }
        return null;
    }

    static Map<String, Object> findUserById(String uid) {
        for (Map<String, Object> u : table("users")) {
            if (u.get("uid").equals(uid)) {
                return u;
            }
        }
        return null;
    }

    static Map<String, Object> findById(String tableName, String id) {
        for (Map<String, Object> row : table(tableName)) {
            if (row.get("id").equals(id)) {
                return row;
            }
        }
        return null;
    }

    // ---------------------------------------------------------
    // PASSWORDS AND LOGIN TOKENS
    // ---------------------------------------------------------

    static String randomText(int bytes) {
        byte[] b = new byte[bytes];
        new SecureRandom().nextBytes(b);
        StringBuilder sb = new StringBuilder();
        for (byte x : b) {
            sb.append(String.format("%02x", x));
        }
        return sb.toString();
    }

    static byte[] pbkdf2(String password, byte[] salt) {
        try {
            PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), salt, 120000, 256);
            return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    // Passwords are never stored. We store a salted hash, as "salt:hash".
    static String hashPassword(String password) {
        byte[] salt = new byte[16];
        new SecureRandom().nextBytes(salt);
        return Base64.getEncoder().encodeToString(salt) + ":"
                + Base64.getEncoder().encodeToString(pbkdf2(password, salt));
    }

    static boolean checkPassword(String password, String stored) {
        String[] parts = stored.split(":");
        byte[] salt = Base64.getDecoder().decode(parts[0]);
        byte[] expected = Base64.getDecoder().decode(parts[1]);
        return MessageDigest.isEqual(expected, pbkdf2(password, salt));
    }

    static String sign(String text) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal(text.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    // A token looks like  payload.signature  and lasts 12 hours
    static String makeToken(String uid) {
        long expires = System.currentTimeMillis() / 1000 + 12 * 3600;
        String payload = Base64.getUrlEncoder().withoutPadding()
                .encodeToString((uid + "|" + expires).getBytes(StandardCharsets.UTF_8));
        return payload + "." + sign(payload);
    }

    // Returns the user id inside a valid token, or null if the token is wrong or expired
    static String readToken(String token) {
        try {
            String[] parts = token.split("\\.");
            if (parts.length != 2 || !MessageDigest.isEqual(sign(parts[0]).getBytes(), parts[1].getBytes())) {
                return null;
            }
            String[] payload = new String(Base64.getUrlDecoder().decode(parts[0]), StandardCharsets.UTF_8).split("\\|");
            return Long.parseLong(payload[1]) > System.currentTimeMillis() / 1000 ? payload[0] : null;
        } catch (Exception e) {
            return null;
        }
    }

    // Finds who is logged in, or stops with "Please log in again."
    static Map<String, Object> currentUser(HttpExchange ex) {
        String header = ex.getRequestHeaders().getFirst("Authorization");
        String uid = (header != null && header.startsWith("Bearer ")) ? readToken(header.substring(7)) : null;
        Map<String, Object> user = (uid == null) ? null : findUserById(uid);
        if (user == null) {
            throw new ApiError(401, "Please log in again.");
        }
        return user;
    }

    // ---------------------------------------------------------
    // HELPERS FOR READING AND SENDING JSON
    // ---------------------------------------------------------

    static String str(Map<String, Object> map, String key) {
        Object value = map.get(key);
        return value instanceof String ? (String) value : null;
    }

    static boolean isRole(Map<String, Object> user, String role) {
        return role.equals(str(user, "role"));
    }

    static boolean isVerified(Map<String, Object> user) {
        return Boolean.TRUE.equals(user.get("verified"));
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> readBody(HttpExchange ex) throws IOException {
        try {
            String text = new String(ex.getRequestBody().readNBytes(100000), StandardCharsets.UTF_8);
            Object parsed = Json.parse(text);
            if (parsed instanceof Map) {
                return (Map<String, Object>) parsed;
            }
        } catch (RuntimeException e) {
            // falls through to the error below
        }
        throw new ApiError(400, "Invalid request.");
    }

    static void send(HttpExchange ex, int status, Object body) throws IOException {
        byte[] bytes = Json.write(body).getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        ex.sendResponseHeaders(status, bytes.length);
        try (OutputStream out = ex.getResponseBody()) {
            out.write(bytes);
        }
    }

    static Map<String, Object> mapOf(Object... pairs) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) {
            map.put((String) pairs[i], pairs[i + 1]);
        }
        return map;
    }

    // What the website receives about a user (never the password)
    static Map<String, Object> userJson(Map<String, Object> u) {
        return mapOf("uid", u.get("uid"), "name", u.get("name"), "email", u.get("email"),
                "role", u.get("role"), "licence", u.get("licence"), "verified", u.get("verified"),
                "doctorId", u.get("doctorId"), "spec", u.get("spec"), "loc", u.get("loc"),
                "days", u.get("days"), "slots", u.get("slots"));
    }

    static String withDr(String name) {
        String n = name == null ? "" : name.trim();
        return n.matches("(?i)^dr\\.?\\s.*") ? n : "Dr. " + n;
    }

    // ---------------------------------------------------------
    // CORS (lets your website, on another address, call this server)
    // ---------------------------------------------------------

    static void addCors(HttpExchange ex) {
        String origin = ex.getRequestHeaders().getFirst("Origin");
        if (origin != null && ALLOWED_ORIGINS.contains(origin)) {
            ex.getResponseHeaders().set("Access-Control-Allow-Origin", origin);
            ex.getResponseHeaders().set("Vary", "Origin");
        }
        ex.getResponseHeaders().set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
        ex.getResponseHeaders().set("Access-Control-Allow-Headers", "Content-Type, Authorization");
    }

    // ---------------------------------------------------------
    // ROUTER: decides which function answers each request
    // ---------------------------------------------------------

    static void handle(HttpExchange ex) throws IOException {

        try {

            addCors(ex);

            String method = ex.getRequestMethod();

            if (method.equals("OPTIONS")) {
                ex.sendResponseHeaders(204, -1);
                ex.close();
                return;
            }

            String path = ex.getRequestURI().getPath().substring(4);   // removes "/api"

            if (path.equals("/health") && method.equals("GET")) {
                send(ex, 200, mapOf("status", "ok"));
            } else if (path.equals("/auth/register") && method.equals("POST")) {
                register(ex);
            } else if (path.equals("/auth/login") && method.equals("POST")) {
                login(ex);
            } else {

                // everything below needs a logged-in user
                Map<String, Object> me = currentUser(ex);

                if (path.equals("/me") && method.equals("GET")) {
                    send(ex, 200, userJson(me));
                } else if (path.equals("/doctors") && method.equals("GET")) {
                    listDoctors(ex);
                } else if (path.equals("/doctors/me") && method.equals("PUT")) {
                    saveProfile(ex, me);
                } else if (path.equals("/appointments") && method.equals("GET")) {
                    listAppointments(ex, me);
                } else if (path.equals("/appointments") && method.equals("POST")) {
                    bookAppointment(ex, me);
                } else if (path.startsWith("/appointments/") && method.equals("PATCH")) {
                    moveAppointment(ex, me, path.substring(14));
                } else if (path.startsWith("/appointments/") && method.equals("DELETE")) {
                    cancelAppointment(ex, me, path.substring(14));
                } else if (path.equals("/visits") && method.equals("GET")) {
                    listVisits(ex, me);
                } else if (path.equals("/visits") && method.equals("POST")) {
                    addVisit(ex, me);
                } else if (path.equals("/records") && method.equals("GET")) {
                    listRecords(ex, me);
                } else if (path.equals("/records") && method.equals("POST")) {
                    addRecord(ex, me);
                } else if (path.equals("/admin/doctors") && method.equals("GET")) {
                    adminListDoctors(ex, me);
                } else if (path.matches("/admin/doctors/[^/]+/verification") && method.equals("PUT")) {
                    adminVerify(ex, me, path.split("/")[3]);
                } else {
                    throw new ApiError(404, "Not found.");
                }
            }

        } catch (ApiError e) {
            send(ex, e.status, mapOf("error", e.getMessage()));
        } catch (Exception e) {
            e.printStackTrace();
            send(ex, 500, mapOf("error", "Something went wrong on the server."));
        }
    }

    // ---------------------------------------------------------
    // SIGN UP AND LOG IN
    // ---------------------------------------------------------

    static void register(HttpExchange ex) throws IOException {

        Map<String, Object> body = readBody(ex);

        String name = str(body, "name") == null ? "" : str(body, "name").trim();
        String email = str(body, "email") == null ? "" : str(body, "email").trim().toLowerCase();
        String password = str(body, "password");
        String role = str(body, "role") == null ? "" : str(body, "role");
        String licence = str(body, "licence") == null ? "" : str(body, "licence").trim();

        if (name.isEmpty() || name.length() > 100) {
            throw new ApiError(400, "Please enter your full name.");
        }
        if (!email.matches("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$")) {
            throw new ApiError(400, "Please enter a valid email address.");
        }
        if (password == null || password.length() < 6) {
            throw new ApiError(400, "Password must contain at least 6 characters.");
        }
        if (!role.equals("patient") && !role.equals("doctor")) {
            throw new ApiError(400, "Invalid role.");
        }
        if (role.equals("doctor") && (licence.isEmpty() || licence.length() > 50)) {
            throw new ApiError(400, "Please enter your medical licence number.");
        }
        if (findUserByEmail(email) != null) {
            throw new ApiError(409, "This email is already registered. Please log in.");
        }

        Map<String, Object> user = newUser(name, email, password, role);   // verified starts as false
        if (role.equals("doctor")) {
            user.put("licence", licence);
        }

        table("users").add(user);
        save();

        send(ex, 200, mapOf("token", makeToken((String) user.get("uid")), "user", userJson(user)));
    }

    static void login(HttpExchange ex) throws IOException {

        Map<String, Object> body = readBody(ex);

        String email = str(body, "email") == null ? "" : str(body, "email").trim();
        String password = str(body, "password");

        Map<String, Object> user = findUserByEmail(email);

        if (user == null || password == null || !checkPassword(password, str(user, "passwordHash"))) {
            throw new ApiError(401, "Incorrect email or password.");
        }

        send(ex, 200, mapOf("token", makeToken((String) user.get("uid")), "user", userJson(user)));
    }

    // ---------------------------------------------------------
    // DOCTORS
    // ---------------------------------------------------------

    // Verified doctors who have saved a profile (what patients search)
    static void listDoctors(HttpExchange ex) throws IOException {

        List<Object> list = new ArrayList<>();

        for (Map<String, Object> d : table("users")) {

            List<?> slots = (List<?>) d.get("slots");

            if (!isRole(d, "doctor") || !isVerified(d) || d.get("doctorId") == null
                    || str(d, "spec") == null || slots == null || slots.isEmpty()) {
                continue;
            }

            list.add(mapOf("id", d.get("doctorId"), "uid", d.get("uid"), "name", withDr(str(d, "name")),
                    "spec", d.get("spec"), "loc", d.get("loc"), "days", d.get("days"), "slots", slots));
        }

        send(ex, 200, list);
    }

    // A doctor saves their specialty, location and availability
    static void saveProfile(HttpExchange ex, Map<String, Object> me) throws IOException {

        if (!isRole(me, "doctor")) {
            throw new ApiError(403, "Only doctors can save a doctor profile.");
        }

        Map<String, Object> body = readBody(ex);

        String spec = str(body, "spec");
        String loc = str(body, "loc") == null ? "" : str(body, "loc").trim();

        if (spec == null || !SPECIALTIES.contains(spec)) {
            throw new ApiError(400, "Please choose a specialty.");
        }
        if (loc.isEmpty() || loc.length() > 100) {
            throw new ApiError(400, "Please enter your clinic location.");
        }
        if (!(body.get("days") instanceof List) || !(body.get("slots") instanceof List)
                || ((List<?>) body.get("days")).isEmpty() || ((List<?>) body.get("slots")).isEmpty()) {
            throw new ApiError(400, "Choose at least one working day and one time slot.");
        }

        List<Object> days = new ArrayList<>();
        for (Object d : (List<?>) body.get("days")) {
            if (!(d instanceof Number) || ((Number) d).longValue() < 0 || ((Number) d).longValue() > 6) {
                throw new ApiError(400, "Invalid working day.");
            }
            days.add(((Number) d).longValue());
        }

        List<Object> slots = new ArrayList<>();
        for (Object s : (List<?>) body.get("slots")) {
            if (!(s instanceof String) || !((String) s).matches("\\d{2}:\\d{2}")) {
                throw new ApiError(400, "Invalid time slot.");
            }
            slots.add(s);
        }

        me.put("spec", spec);
        me.put("loc", loc);
        me.put("days", days);
        me.put("slots", slots);
        save();

        send(ex, 200, userJson(me));
    }

    // ---------------------------------------------------------
    // APPOINTMENTS
    // ---------------------------------------------------------

    // A patient sees their own appointments, a verified doctor sees theirs
    static void listAppointments(HttpExchange ex, Map<String, Object> me) throws IOException {

        List<Object> list = new ArrayList<>();

        for (Map<String, Object> a : table("appointments")) {
            boolean mine = (isRole(me, "patient") && a.get("patientUid").equals(me.get("uid")))
                    || (isRole(me, "doctor") && isVerified(me) && a.get("doctorUid").equals(me.get("uid")));
            if (mine) {
                list.add(a);
            }
        }

        send(ex, 200, list);
    }

    // Returns a problem message, or null if the doctor offers this date and time
    static String checkSlot(Map<String, Object> doctor, String date, String time) {

        if (doctor == null || !isRole(doctor, "doctor") || !isVerified(doctor) || doctor.get("doctorId") == null) {
            return "This doctor is not available for booking.";
        }
        if (date == null || !date.matches("\\d{4}-\\d{2}-\\d{2}") || time == null || !time.matches("\\d{2}:\\d{2}")) {
            return "Please choose a valid date and time.";
        }

        LocalDate day;
        try {
            day = LocalDate.parse(date);
        } catch (Exception e) {
            return "Please choose a valid date and time.";
        }

        if (day.isBefore(LocalDate.now())) {
            return "Please choose a future date.";
        }

        List<?> slots = (List<?>) doctor.get("slots");
        if (slots == null || !slots.contains(time)) {
            return "This doctor does not offer that time.";
        }

        // Java: Monday = 1 ... Sunday = 7. The website uses Sunday = 0.
        List<?> days = (List<?>) doctor.get("days");
        long weekday = day.getDayOfWeek().getValue() % 7;
        if (days != null && !days.isEmpty() && !days.contains(weekday)) {
            return "This doctor does not work on that day.";
        }

        return null;
    }

    // Is this doctor already booked at this date and time? (ignoring one appointment id)
    static boolean isTaken(String doctorUid, String date, String time, String ignoreId) {
        for (Map<String, Object> a : table("appointments")) {
            if (a.get("doctorUid").equals(doctorUid) && a.get("date").equals(date)
                    && a.get("time").equals(time) && !a.get("id").equals(ignoreId)) {
                return true;
            }
        }
        return false;
    }

    static void bookAppointment(HttpExchange ex, Map<String, Object> me) throws IOException {

        if (!isRole(me, "patient")) {
            throw new ApiError(403, "Only patients can book appointments.");
        }

        Map<String, Object> body = readBody(ex);
        String doctorUid = str(body, "doctorUid");
        String date = str(body, "date");
        String time = str(body, "time");

        Map<String, Object> doctor = doctorUid == null ? null : findUserById(doctorUid);

        String problem = checkSlot(doctor, date, time);
        if (problem != null) {
            throw new ApiError(400, problem);
        }
        if (isTaken(doctorUid, date, time, "")) {
            throw new ApiError(409, "This time slot is already booked.");
        }

        Map<String, Object> a = new LinkedHashMap<>();
        a.put("id", java.util.UUID.randomUUID().toString());
        a.put("patientUid", me.get("uid"));
        a.put("patientName", me.get("name"));
        a.put("doctorUid", doctor.get("uid"));
        a.put("doctorId", doctor.get("doctorId"));
        a.put("doctorName", withDr(str(doctor, "name")));
        a.put("doctor", withDr(str(doctor, "name")));
        a.put("date", date);
        a.put("time", time);
        a.put("status", "booked");
        a.put("createdAt", java.time.Instant.now().toString());

        table("appointments").add(a);
        save();

        send(ex, 201, a);
    }

    // Reschedule: change the date and time of one of your own appointments
    static void moveAppointment(HttpExchange ex, Map<String, Object> me, String id) throws IOException {

        Map<String, Object> a = findById("appointments", id);

        if (a == null || !a.get("patientUid").equals(me.get("uid"))) {
            throw new ApiError(404, "Appointment not found.");
        }

        Map<String, Object> body = readBody(ex);
        String date = str(body, "date");
        String time = str(body, "time");

        String problem = checkSlot(findUserById((String) a.get("doctorUid")), date, time);
        if (problem != null) {
            throw new ApiError(400, problem);
        }
        if (isTaken((String) a.get("doctorUid"), date, time, id)) {
            throw new ApiError(409, "This time slot is already booked.");
        }

        a.put("date", date);
        a.put("time", time);
        save();

        send(ex, 200, a);
    }

    static void cancelAppointment(HttpExchange ex, Map<String, Object> me, String id) throws IOException {

        Map<String, Object> a = findById("appointments", id);

        if (a == null || !a.get("patientUid").equals(me.get("uid"))) {
            throw new ApiError(404, "Appointment not found.");
        }

        table("appointments").remove(a);
        save();

        send(ex, 200, mapOf("ok", true));
    }

    // ---------------------------------------------------------
    // VISITS (diagnosis and prescription)
    // ---------------------------------------------------------

    // A patient sees their own. A verified doctor sees the ones they wrote. Oldest first.
    static void listVisits(HttpExchange ex, Map<String, Object> me) throws IOException {

        List<Object> list = new ArrayList<>();

        for (Map<String, Object> v : table("visits")) {
            boolean mine = (isRole(me, "patient") && v.get("patientUid").equals(me.get("uid")))
                    || (isRole(me, "doctor") && isVerified(me) && v.get("doctorUid").equals(me.get("uid")));
            if (mine) {
                list.add(v);
            }
        }

        send(ex, 200, list);
    }

    // A doctor writes a diagnosis and prescription for a patient who has booked with them
    static void addVisit(HttpExchange ex, Map<String, Object> me) throws IOException {

        if (!isRole(me, "doctor") || !isVerified(me)) {
            throw new ApiError(403, "Only verified doctors can add a prescription.");
        }

        Map<String, Object> body = readBody(ex);

        String patientUid = str(body, "patientUid");
        String dx = str(body, "dx") == null ? "" : str(body, "dx").trim();
        String med = str(body, "med") == null ? "" : str(body, "med").trim();
        String note = str(body, "note") == null ? "" : str(body, "note").trim();
        String time = str(body, "time");

        Map<String, Object> patient = patientUid == null ? null : findUserById(patientUid);

        if (patient == null || !isRole(patient, "patient")) {
            throw new ApiError(400, "Please choose a patient.");
        }

        boolean hasBooked = false;
        for (Map<String, Object> a : table("appointments")) {
            if (a.get("doctorUid").equals(me.get("uid")) && a.get("patientUid").equals(patientUid)) {
                hasBooked = true;
            }
        }
        if (!hasBooked) {
            throw new ApiError(403, "You can only add a prescription for a patient who has booked with you.");
        }

        if (dx.isEmpty() || dx.length() > 2000) {
            throw new ApiError(400, "Please enter the diagnosis (up to 2000 characters).");
        }
        if (med.isEmpty() || med.length() > 500) {
            throw new ApiError(400, "Please enter the medicine (up to 500 characters).");
        }
        if (note.length() > 500) {
            throw new ApiError(400, "Instructions can be up to 500 characters.");
        }
        // the reminder time is optional
        if (time == null) {
            time = "";
        }
        if (!time.isEmpty() && !time.matches("\\d{2}:\\d{2}")) {
            throw new ApiError(400, "Please choose a valid reminder time.");
        }

        Map<String, Object> v = new LinkedHashMap<>();
        v.put("id", java.util.UUID.randomUUID().toString());
        v.put("patientUid", patient.get("uid"));
        v.put("patient", patient.get("name"));
        v.put("doctorUid", me.get("uid"));
        v.put("doctor", withDr(str(me, "name")));
        v.put("date", LocalDate.now().toString());
        v.put("dx", dx);
        v.put("med", med);
        v.put("note", note);
        v.put("time", time);
        v.put("createdAt", java.time.Instant.now().toString());

        table("visits").add(v);
        save();

        send(ex, 201, v);
    }

    // ---------------------------------------------------------
    // MEDICAL RECORDS (PDF links uploaded by patients)
    // ---------------------------------------------------------

    // A patient sees their own. A verified doctor sees those of patients who booked with them.
    static void listRecords(HttpExchange ex, Map<String, Object> me) throws IOException {

        List<Object> list = new ArrayList<>();

        for (Map<String, Object> r : table("records")) {
            boolean mine = isRole(me, "patient") && r.get("patientUid").equals(me.get("uid"));
            if (!mine && isRole(me, "doctor") && isVerified(me)) {
                for (Map<String, Object> a : table("appointments")) {
                    if (a.get("doctorUid").equals(me.get("uid")) && a.get("patientUid").equals(r.get("patientUid"))) {
                        mine = true;
                        break;
                    }
                }
            }
            if (mine) {
                list.add(r);
            }
        }

        send(ex, 200, list);
    }

    static void addRecord(HttpExchange ex, Map<String, Object> me) throws IOException {

        if (!isRole(me, "patient")) {
            throw new ApiError(403, "Only patients can upload records.");
        }

        Map<String, Object> body = readBody(ex);
        String name = str(body, "name") == null ? "" : str(body, "name").trim();
        String url = str(body, "url") == null ? "" : str(body, "url").trim();

        if (name.isEmpty() || name.length() > 200) {
            throw new ApiError(400, "Invalid file name.");
        }
        // only links to our Cloudinary account are accepted
        if (!url.startsWith("https://res.cloudinary.com/") || url.length() > 500) {
            throw new ApiError(400, "Invalid file link.");
        }

        Map<String, Object> r = new LinkedHashMap<>();
        r.put("id", java.util.UUID.randomUUID().toString());
        r.put("patientUid", me.get("uid"));
        r.put("patient", me.get("name"));
        r.put("name", name);
        r.put("url", url);
        r.put("publicId", str(body, "publicId"));
        r.put("date", LocalDate.now().toString());
        r.put("createdAt", java.time.Instant.now().toString());

        table("records").add(r);
        save();

        send(ex, 201, r);
    }

    // ---------------------------------------------------------
    // ADMIN
    // ---------------------------------------------------------

    static void adminListDoctors(HttpExchange ex, Map<String, Object> me) throws IOException {

        if (!isRole(me, "admin")) {
            throw new ApiError(403, "Administrators only.");
        }

        List<Object> list = new ArrayList<>();
        for (Map<String, Object> u : table("users")) {
            if (isRole(u, "doctor")) {
                list.add(userJson(u));
            }
        }

        send(ex, 200, list);
    }

    // Verify a doctor (and give them the next free doctor ID) or remove verification
    static void adminVerify(HttpExchange ex, Map<String, Object> me, String uid) throws IOException {

        if (!isRole(me, "admin")) {
            throw new ApiError(403, "Administrators only.");
        }

        Map<String, Object> doctor = findUserById(uid);

        if (doctor == null || !isRole(doctor, "doctor")) {
            throw new ApiError(404, "Doctor not found.");
        }

        boolean verify = Boolean.TRUE.equals(readBody(ex).get("verified"));

        if (verify && doctor.get("doctorId") == null) {
            long highest = 0;
            for (Map<String, Object> u : table("users")) {
                if (u.get("doctorId") instanceof Number) {
                    highest = Math.max(highest, ((Number) u.get("doctorId")).longValue());
                }
            }
            doctor.put("doctorId", highest + 1);
        }

        doctor.put("verified", verify);
        save();

        send(ex, 200, userJson(doctor));
    }

    // ---------------------------------------------------------
    // A SMALL JSON READER AND WRITER (so no outside library is needed)
    // Turns text into Maps, Lists, Strings, Numbers, Booleans and null, and back.
    // ---------------------------------------------------------

    static class Json {

        private final String s;
        private int i = 0;

        private Json(String s) {
            this.s = s;
        }

        static Object parse(String text) {
            Json j = new Json(text);
            j.skip();
            Object value = j.value();
            j.skip();
            if (j.i != j.s.length()) {
                throw new RuntimeException("Unexpected text after the JSON");
            }
            return value;
        }

        private void skip() {
            while (i < s.length() && Character.isWhitespace(s.charAt(i))) {
                i++;
            }
        }

        private void expect(char c) {
            if (i >= s.length() || s.charAt(i) != c) {
                throw new RuntimeException("Expected '" + c + "'");
            }
            i++;
        }

        private Object value() {

            skip();

            if (i >= s.length()) {
                throw new RuntimeException("Unexpected end");
            }

            char c = s.charAt(i);

            if (c == '{') {
                Map<String, Object> map = new LinkedHashMap<>();
                i++;
                skip();
                if (s.charAt(i) == '}') {
                    i++;
                    return map;
                }
                while (true) {
                    skip();
                    String key = string();
                    skip();
                    expect(':');
                    map.put(key, value());
                    skip();
                    if (s.charAt(i) == ',') {
                        i++;
                    } else {
                        expect('}');
                        return map;
                    }
                }
            }

            if (c == '[') {
                List<Object> list = new ArrayList<>();
                i++;
                skip();
                if (s.charAt(i) == ']') {
                    i++;
                    return list;
                }
                while (true) {
                    list.add(value());
                    skip();
                    if (s.charAt(i) == ',') {
                        i++;
                    } else {
                        expect(']');
                        return list;
                    }
                }
            }

            if (c == '"') {
                return string();
            }
            if (s.startsWith("true", i)) {
                i += 4;
                return Boolean.TRUE;
            }
            if (s.startsWith("false", i)) {
                i += 5;
                return Boolean.FALSE;
            }
            if (s.startsWith("null", i)) {
                i += 4;
                return null;
            }

            // a number
            int start = i;
            while (i < s.length() && "+-0123456789.eE".indexOf(s.charAt(i)) >= 0) {
                i++;
            }
            String number = s.substring(start, i);
            if (number.isEmpty()) {
                throw new RuntimeException("Unexpected character");
            }
            if (number.contains(".") || number.contains("e") || number.contains("E")) {
                return Double.parseDouble(number);
            }
            return Long.parseLong(number);
        }

        private String string() {
            expect('"');
            StringBuilder sb = new StringBuilder();
            while (s.charAt(i) != '"') {
                char c = s.charAt(i++);
                if (c == '\\') {
                    char e = s.charAt(i++);
                    switch (e) {
                        case 'n': sb.append('\n'); break;
                        case 't': sb.append('\t'); break;
                        case 'r': sb.append('\r'); break;
                        case 'b': sb.append('\b'); break;
                        case 'f': sb.append('\f'); break;
                        case 'u':
                            sb.append((char) Integer.parseInt(s.substring(i, i + 4), 16));
                            i += 4;
                            break;
                        default: sb.append(e);   // \" \\ and \/
                    }
                } else {
                    sb.append(c);
                }
            }
            i++;
            return sb.toString();
        }

        // Turns Maps, Lists, Strings, Numbers, Booleans and null into JSON text
        static String write(Object v) {
            StringBuilder sb = new StringBuilder();
            write(v, sb);
            return sb.toString();
        }

        private static void write(Object v, StringBuilder sb) {
            if (v == null) {
                sb.append("null");
            } else if (v instanceof String) {
                sb.append('"');
                for (char c : ((String) v).toCharArray()) {
                    if (c == '"') sb.append("\\\"");
                    else if (c == '\\') sb.append("\\\\");
                    else if (c == '\n') sb.append("\\n");
                    else if (c == '\r') sb.append("\\r");
                    else if (c == '\t') sb.append("\\t");
                    else if (c < 32) sb.append(String.format("\\u%04x", (int) c));
                    else sb.append(c);
                }
                sb.append('"');
            } else if (v instanceof Map) {
                sb.append('{');
                boolean first = true;
                for (Map.Entry<?, ?> e : ((Map<?, ?>) v).entrySet()) {
                    if (!first) sb.append(',');
                    first = false;
                    write(String.valueOf(e.getKey()), sb);
                    sb.append(':');
                    write(e.getValue(), sb);
                }
                sb.append('}');
            } else if (v instanceof List) {
                sb.append('[');
                boolean first = true;
                for (Object item : (List<?>) v) {
                    if (!first) sb.append(',');
                    first = false;
                    write(item, sb);
                }
                sb.append(']');
            } else {
                sb.append(v);   // numbers and true/false
            }
        }
    }
}
