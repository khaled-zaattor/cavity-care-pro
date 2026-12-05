<?php

namespace App\Support;

use App\Models\Doctor;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;

/**
 * Independent-doctor ("own books") visibility rules.
 *
 * Exact port of the Supabase helpers in
 * supabase/migrations/20261119120000_independent_doctors.sql:
 *
 *   can_see_doctor_books(doc)     -> canSeeBooks()   / scopeBooks()
 *   can_see_doctor_schedule(doc)  -> canSeeSchedule()/ scopeSchedule()
 *   can_read_treatment_catalog()  -> canReadCatalog()/ scopeCatalog()
 *
 * A NULL doctor id means "clinic" (e.g. the clinic treatment catalog).
 */
final class DoctorBooks
{
    /** @var array<string, self> per-request cache keyed by user id */
    private static array $instances = [];

    /** @var string[]|null ids of doctors with has_own_books */
    private ?array $independentIds = null;

    private ?Doctor $doctor;

    private function __construct(private readonly User $user)
    {
        $this->doctor = $user->doctor()->first();
    }

    public static function for(User $user): self
    {
        return self::$instances[$user->getKey()] ??= new self($user);
    }

    /** Call after changing doctors.has_own_books / user links (and between tests). */
    public static function flush(): void
    {
        self::$instances = [];
    }

    public function currentDoctorId(): ?string
    {
        return $this->doctor?->getKey();
    }

    /** @var string[]|null */
    private ?array $specialtyIds = null;

    /** Specialties of the logged-in doctor (empty when the user is not a doctor). */
    public function currentSpecialtyIds(): array
    {
        return $this->specialtyIds ??= $this->doctor
            ? $this->doctor->specialties()->pluck('specialties.id')->all()
            : [];
    }

    /**
     * Treatment catalog (2026-11-25): split by specialty only. A doctor sees
     * the treatments of their specialties; admin, reception and assistants
     * see every specialty. A doctor with no specialty set sees everything.
     */
    public function catalogSpecialtyIds(): ?array
    {
        if ($this->user->isSuperAdmin() || ! $this->user->hasRole(Role::DOCTOR)) {
            return null;
        }
        $ids = $this->currentSpecialtyIds();

        return $ids === [] ? null : $ids;
    }

    public function isIndependentDoctor(): bool
    {
        return (bool) $this->doctor?->has_own_books;
    }

    /**
     * Shared books are split by specialty (2026-12-03): a doctor without own
     * books shares only with doctors who have one of their specialties, so a
     * gynecologist never sees dental appointments, records or money. Applies
     * to logged-in doctors with specialties; admin, reception and assistants
     * keep the whole clinic.
     */
    private function splitsBySpecialty(): bool
    {
        return $this->doctor !== null
            && $this->user->hasRole(Role::DOCTOR)
            && ! $this->user->isSuperAdmin()
            && $this->currentSpecialtyIds() !== [];
    }

    /** @var string[]|null */
    private ?array $colleagueIds = null;

    /** @return string[] this doctor + shared-books doctors with a common specialty */
    private function colleagueIds(): array
    {
        return $this->colleagueIds ??= array_values(array_unique([
            $this->currentDoctorId(),
            ...Doctor::withTrashed()
                ->where('has_own_books', false)
                ->whereHas('specialties', fn (Builder $q) => $q->whereIn('specialties.id', $this->currentSpecialtyIds()))
                ->pluck('id')
                ->all(),
        ]));
    }

    /** @return string[] */
    private function independentDoctorIds(): array
    {
        return $this->independentIds ??= Doctor::withTrashed()
            ->where('has_own_books', true)
            ->pluck('id')
            ->all();
    }

    // ------------------------------------------------------------------
    // Single-row checks (used by policies)
    // ------------------------------------------------------------------

    public function canSeeBooks(?string $doctorId): bool
    {
        if ($this->user->isSuperAdmin()) {
            return true;
        }
        if ($doctorId !== null && $doctorId === $this->currentDoctorId()) {
            return true;
        }
        if ($this->isIndependentDoctor()) {
            return false;
        }
        if ($this->splitsBySpecialty()) {
            return $doctorId === null || in_array($doctorId, $this->colleagueIds(), true);
        }

        return $doctorId === null || ! in_array($doctorId, $this->independentDoctorIds(), true);
    }

    /**
     * A row tagged with a specialty (appointment, treatment record) is hidden
     * from a doctor of other specialties, even when a shared colleague with
     * several specialties made it. Their own rows always show.
     */
    public function canSeeSpecialty(?string $doctorId, ?string $specialtyId): bool
    {
        if ($specialtyId === null || ! $this->splitsBySpecialty() || ($doctorId !== null && $doctorId === $this->currentDoctorId())) {
            return true;
        }

        return in_array($specialtyId, $this->currentSpecialtyIds(), true);
    }

    public function scopeSpecialty(Builder $query, string $specialtyColumn, string $doctorColumn): Builder
    {
        if (! $this->splitsBySpecialty()) {
            return $query;
        }

        return $query->where(fn (Builder $q) => $q
            ->whereNull($specialtyColumn)
            ->orWhereIn($specialtyColumn, $this->currentSpecialtyIds())
            ->orWhere($doctorColumn, $this->currentDoctorId()));
    }

    public function canSeeSchedule(?string $doctorId): bool
    {
        return $this->canSeeBooks($doctorId) || $this->user->hasRole(Role::RECEPTIONIST);
    }

    public function canReadCatalog(?string $doctorId): bool
    {
        return $this->canSeeBooks($doctorId) || $this->user->hasRole(Role::RECEPTIONIST);
    }

    // ------------------------------------------------------------------
    // Query scopes (used for listings) — same logic as SQL WHERE clauses
    // ------------------------------------------------------------------

    public function scopeBooks(Builder $query, string $column): Builder
    {
        if ($this->user->isSuperAdmin()) {
            return $query;
        }

        if ($this->isIndependentDoctor()) {
            return $query->where($column, $this->currentDoctorId());
        }
        if ($this->splitsBySpecialty()) {
            return $query->where(fn (Builder $q) => $q->whereNull($column)->orWhereIn($column, $this->colleagueIds()));
        }

        $hidden = array_values(array_diff($this->independentDoctorIds(), array_filter([$this->currentDoctorId()])));
        if ($hidden === []) {
            return $query;
        }

        return $query->where(fn (Builder $q) => $q->whereNull($column)->orWhereNotIn($column, $hidden));
    }

    public function scopeSchedule(Builder $query, string $column): Builder
    {
        return $this->user->hasRole(Role::RECEPTIONIST) ? $query : $this->scopeBooks($query, $column);
    }

    // ------------------------------------------------------------------
    // Waiting room (2026-12-03): split by specialty for every doctor login,
    // own books or not. Other roles see the whole room.
    // ------------------------------------------------------------------

    private function splitsWaitingRoom(): bool
    {
        return $this->doctor !== null && $this->user->hasRole(Role::DOCTOR) && ! $this->user->isSuperAdmin()
            && $this->currentSpecialtyIds() !== [];
    }

    /** @var string[]|null */
    private ?array $sameSpecialtyIds = null;

    /** @return string[] this doctor + every doctor with a common specialty */
    private function sameSpecialtyDoctorIds(): array
    {
        return $this->sameSpecialtyIds ??= array_values(array_unique([
            $this->currentDoctorId(),
            ...Doctor::withTrashed()
                ->whereHas('specialties', fn (Builder $q) => $q->whereIn('specialties.id', $this->currentSpecialtyIds()))
                ->pluck('id')
                ->all(),
        ]));
    }

    /**
     * A waiting patient shows to a doctor when the entry's doctor (if set)
     * shares a specialty with them and the linked appointment (if any) is in
     * one of their specialties. Patients not yet given a doctor or an
     * appointment show to everyone.
     */
    public function canSeeWaitingEntry(?string $doctorId, ?string $appointmentSpecialtyId): bool
    {
        if (! $this->splitsWaitingRoom() || ($doctorId !== null && $doctorId === $this->currentDoctorId())) {
            return true;
        }
        if ($doctorId !== null && ! in_array($doctorId, $this->sameSpecialtyDoctorIds(), true)) {
            return false;
        }

        return $appointmentSpecialtyId === null || in_array($appointmentSpecialtyId, $this->currentSpecialtyIds(), true);
    }

    public function scopeWaitingRoom(Builder $query): Builder
    {
        if (! $this->splitsWaitingRoom()) {
            return $query;
        }
        $me = $this->currentDoctorId();

        return $query
            ->where(fn (Builder $q) => $q->whereNull('waiting_list.doctor_id')->orWhereIn('waiting_list.doctor_id', $this->sameSpecialtyDoctorIds()))
            ->where(fn (Builder $q) => $q
                ->whereNull('waiting_list.appointment_id')
                ->orWhere('waiting_list.doctor_id', $me)
                ->orWhereHas('appointment', fn (Builder $a) => $a
                    ->whereNull('appointments.specialty_id')
                    ->orWhereIn('appointments.specialty_id', $this->currentSpecialtyIds())));
    }

    public function scopeCatalog(Builder $query, string $column): Builder
    {
        return $this->user->hasRole(Role::RECEPTIONIST) ? $query : $this->scopeBooks($query, $column);
    }
}
