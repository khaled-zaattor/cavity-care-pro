<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\Doctor;
use App\Models\Payment;
use App\Models\Specialty;
use App\Models\User;
use App\Models\WaitingListEntry;
use App\Support\DoctorBooks;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsClinic;
use Tests\TestCase;

/** 2026-12-03: shared books are shared only between doctors of the same specialty. */
class SpecialtyBooksTest extends TestCase
{
    use BuildsClinic, RefreshDatabase;

    private User $gynUser;

    private Doctor $gynDoctor;

    private Appointment $gynAppointment;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildClinic();

        $gyn = Specialty::create(['name_ar' => 'طب نسائي', 'code' => 'gyn', 'is_dental' => false]);
        $this->gynUser = User::factory()->create(['role' => 'doctor']);
        $this->gynDoctor = Doctor::create(['full_name' => 'Gyn Doctor', 'user_id' => $this->gynUser->id]);
        $this->gynDoctor->specialties()->attach($gyn->id, ['is_primary' => true]);
        $this->gynAppointment = Appointment::create([
            'patient_id' => $this->clinicAppointment->patient_id, 'doctor_id' => $this->gynDoctor->id,
            'specialty_id' => $gyn->id, 'scheduled_at' => now(), 'status' => 'Scheduled',
        ]);
        DoctorBooks::flush();
    }

    private function appointmentIds(User $user): array
    {
        DoctorBooks::flush();

        return collect($this->actingAs($user)->getJson('/appointments')->assertOk()->json('data'))->pluck('id')->all();
    }

    public function test_a_gynecologist_never_sees_dental_appointments_records_or_money(): void
    {
        $ids = $this->appointmentIds($this->gynUser);
        $this->assertContains($this->gynAppointment->id, $ids);
        $this->assertNotContains($this->clinicAppointment->id, $ids);

        $this->actingAs($this->gynUser)->getJson("/appointments/{$this->clinicAppointment->id}")->assertForbidden();
        $patientId = $this->clinicAppointment->patient_id;
        $payments = collect($this->actingAs($this->gynUser)->getJson("/patients/{$patientId}/payments")->assertOk()->json('data'))->pluck('id');
        $this->assertNotContains($this->clinicPayment->id, $payments);
        $records = collect($this->actingAs($this->gynUser)->getJson("/patients/{$patientId}/treatment-records")->assertOk()->json('data'))->pluck('doctor_id');
        $this->assertNotContains($this->clinicDoctor->id, $records);

        // and the dentist doesn't see the gynecology appointment
        $this->assertNotContains($this->gynAppointment->id, $this->appointmentIds($this->clinicDoctorUser));
    }

    public function test_doctors_of_the_same_specialty_still_share(): void
    {
        $dental = Specialty::where('code', 'dental')->first();
        $user = User::factory()->create(['role' => 'doctor']);
        $second = Doctor::create(['full_name' => 'Second Dentist', 'user_id' => $user->id]);
        $second->specialties()->attach($dental->id, ['is_primary' => true]);

        $this->assertContains($this->clinicAppointment->id, $this->appointmentIds($user));
    }

    public function test_a_colleagues_appointment_in_another_specialty_stays_hidden(): void
    {
        // a dentist who also practises gynecology: shares books with the gynecologist,
        // but their dental appointments stay hidden from her
        $gyn = Specialty::where('code', 'gyn')->first();
        $this->clinicDoctor->specialties()->attach($gyn->id, ['is_primary' => false]);

        $ids = $this->appointmentIds($this->gynUser);
        $this->assertNotContains($this->clinicAppointment->id, $ids);
        $this->assertContains($this->gynAppointment->id, $ids);
    }

    public function test_admin_and_reception_still_see_every_specialty(): void
    {
        foreach ([$this->admin, $this->receptionist] as $user) {
            $ids = $this->appointmentIds($user);
            $this->assertContains($this->clinicAppointment->id, $ids);
            $this->assertContains($this->gynAppointment->id, $ids);
        }
        $this->assertNotNull(Payment::find($this->clinicPayment->id));
    }

    public function test_the_waiting_room_is_split_by_specialty_for_doctors(): void
    {
        $patient = $this->clinicAppointment->patient_id;
        $dentalEntry = WaitingListEntry::create(['patient_id' => $patient, 'doctor_id' => $this->clinicDoctor->id, 'appointment_id' => $this->clinicAppointment->id, 'clinic_arrival_time' => now(), 'status' => 'waiting']);
        $gynEntry = WaitingListEntry::create(['patient_id' => $patient, 'doctor_id' => $this->gynDoctor->id, 'appointment_id' => $this->gynAppointment->id, 'clinic_arrival_time' => now(), 'status' => 'in_examination']);
        $walkIn = WaitingListEntry::create(['patient_id' => $patient, 'clinic_arrival_time' => now(), 'status' => 'waiting']);

        $seen = function (User $u) {
            DoctorBooks::flush();

            return collect($this->actingAs($u)->getJson('/waiting-list')->assertOk()->json('data'))->pluck('id')->all();
        };
        $this->assertEqualsCanonicalizing([$gynEntry->id, $walkIn->id], $seen($this->gynUser));
        $this->assertEqualsCanonicalizing([$dentalEntry->id, $walkIn->id], $seen($this->clinicDoctorUser));
        $this->assertCount(3, $seen($this->receptionist));

        // nor can she change or remove the dental patient's entry
        DoctorBooks::flush();
        $this->actingAs($this->gynUser)->patchJson("/waiting-list/{$dentalEntry->id}", ['action' => 'complete'])->assertForbidden();
        $this->actingAs($this->gynUser)->deleteJson("/waiting-list/{$dentalEntry->id}")->assertForbidden();
        // while her own patient's entry is hers to update
        $this->actingAs($this->gynUser)->patchJson("/waiting-list/{$gynEntry->id}", ['action' => 'complete'])->assertOk();
    }
}
