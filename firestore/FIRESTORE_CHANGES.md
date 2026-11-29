# MedicAide: Firestore changes

For the owner of the Firebase project (`medicaide-304b5`).

## What changed in the app

New doctors can now enter their specialty, clinic location, working days and
time slots. This is saved in a new collection called `doctors`, which patients
search to find doctors. The existing `users` and `appointments` rules do not
need to change. **Only one block has to be added.**

`firestore.rules` in this folder is the current rules file with that block
added at the bottom. Everything above it is unchanged.

## Change 1 (required): add the `doctors` rule

Add this inside `match /databases/{database}/documents { ... }`, after the
`appointments` block:

```
// DOCTOR PROFILES
match /doctors/{doctorUid} {

  allow read: if request.auth != null;

  allow create, update: if request.auth != null
    && request.auth.uid == doctorUid
    && request.resource.data.uid == doctorUid
    && get(
      /databases/$(database)/documents/users/$(doctorUid)
    ).data.role == 'doctor'
    && request.resource.data.verified == get(
      /databases/$(database)/documents/users/$(doctorUid)
    ).data.verified
    && request.resource.data.get('doctorId', null) == get(
      /databases/$(database)/documents/users/$(doctorUid)
    ).data.get('doctorId', null)
    && request.resource.data.spec is string
    && request.resource.data.loc is string
    && request.resource.data.days is list
    && request.resource.data.slots is list;

  allow delete: if false;
}
```

What it does: any logged-in user can read doctor profiles (they contain only
name, specialty, location, days, slots, verified and doctorId; no email or
licence). A doctor can write only their own profile. Their public `verified`
and `doctorId` must equal the values in their `users` document, which they
cannot change themselves, so nobody can approve themselves or take someone
else's doctor ID.

If you manage rules from a `firestore.rules` file with `firebase deploy`, edit
that file. Deploying can overwrite rules edited in the console.

## How to approve a new doctor (this changed)

Your appointment rules require the doctor's `users` document to have a
`verified: true` AND a whole-number `doctorId`. So for each new doctor:

1. Firestore Database > Data > `users` > open the doctor's document.
2. Set `verified` to `true` (boolean).
3. Add `doctorId` as a **number** that nobody else has (Meera is 1, so use
   2, 3, 4 ...).
4. Tell the doctor to log in and open their dashboard once. This copies
   `verified` and `doctorId` into their public profile.
5. After they have also saved their profile (specialty, location, days,
   slots), patients can find and book them.

## Data cleanup (optional)

Dr. Meera Iyer's `users` document has both `doctorId` and `doctor_id`. The app
and the rules only use `doctorId`; `doctor_id` can be deleted.

## How to test before clicking Publish

Use the Rules Playground, or test on the site:

1. Sign up as a new doctor and save the profile. Should succeed.
2. Log in as a patient. The new doctor should NOT appear yet.
3. Set `verified: true` and `doctorId: 2` on that doctor, then log in as the
   doctor and open the dashboard once.
4. As a patient, search again. The doctor should appear with the right
   specialty and location. Book a slot.
5. As the doctor, the booking should appear in "My schedule".
6. As a patient, check that your own appointments still load, and that you
   can reschedule and cancel.

## Known limits

- Two patients can still book the same slot, because a patient's page only
  loads their own appointments. Fixing it needs a separate "booked slots"
  collection or a server-side check.
- Diagnoses, prescriptions and the records list are still stored in the
  browser's local storage, not in Firestore.
