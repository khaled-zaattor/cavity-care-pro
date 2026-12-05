<?php

namespace Tests\Feature;

use App\Models\ActivityLog;
use App\Models\Doctor;
use App\Models\Specialty;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsClinic;
use Tests\TestCase;

/** 2026-12-03: a doctor's login is deleted with the doctor and can't be shared. */
class DoctorLoginTest extends TestCase
{
    use BuildsClinic, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildClinic();
    }

    public function test_deleting_a_doctor_deletes_its_login_but_keeps_history(): void
    {
        $login = $this->clinicDoctorUser;

        $this->actingAs($this->admin)->deleteJson("/doctors/{$this->clinicDoctor->id}")->assertNoContent();

        $this->assertSoftDeleted('doctors', ['id' => $this->clinicDoctor->id]);
        $this->assertNull(User::find($login->id));
        // the appointment history stays with the (soft-deleted) doctor
        $this->assertSame($this->clinicDoctor->id, $this->clinicAppointment->fresh()->doctor_id);
    }

    public function test_only_a_system_admin_can_delete_a_doctor_with_a_login(): void
    {
        // a non-admin never removes a login
        $res = $this->actingAs($this->receptionist)->deleteJson("/doctors/{$this->kidsDoctor->id}");
        $res->assertForbidden();
        $this->assertNotNull(User::find($this->kidsDoctorUser->id));
        $this->assertNotSoftDeleted('doctors', ['id' => $this->kidsDoctor->id]);
    }

    public function test_an_admin_login_is_only_unlinked(): void
    {
        $specialty = Specialty::first();
        $doctor = Doctor::create(['full_name' => 'Owner', 'user_id' => $this->admin->id]);
        $doctor->specialties()->attach($specialty->id, ['is_primary' => true]);

        $this->actingAs($this->admin)->deleteJson("/doctors/{$doctor->id}")->assertNoContent();

        $this->assertNotNull(User::find($this->admin->id));
    }

    public function test_a_login_used_by_another_doctor_cannot_be_linked_and_freed_logins_can(): void
    {
        $specialty = Specialty::first();
        $body = ['full_name' => 'New', 'specialty_ids' => [$specialty->id], 'user_id' => $this->kidsDoctorUser->id];

        $this->actingAs($this->admin)->postJson('/doctors', $body)->assertStatus(422);

        // a login left on a doctor deleted the old way (soft delete only) is free again
        $free = User::factory()->create(['role' => 'doctor']);
        $old = Doctor::create(['full_name' => 'Old', 'user_id' => $free->id]);
        $old->delete();
        $this->actingAs($this->admin)->postJson('/doctors', [...$body, 'user_id' => $free->id])
            ->assertCreated()->assertJsonPath('data.user_id', $free->id);
        $this->assertNull(Doctor::withTrashed()->find($old->id)->user_id);

        // the users list says which logins are taken
        $users = collect($this->actingAs($this->admin)->getJson('/admin/users?role=doctor')->assertOk()->json('data'))->keyBy('id');
        $this->assertNotNull($users[$this->kidsDoctorUser->id]['doctor']);
    }
}
