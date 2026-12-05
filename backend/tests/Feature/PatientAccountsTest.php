<?php

namespace Tests\Feature;

use App\Models\Patient;
use App\Models\TreatmentRecord;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsClinic;
use Tests\TestCase;

/** 2026-12-01: father/mother names, the shared file number, named balances. */
class PatientAccountsTest extends TestCase
{
    use BuildsClinic, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildClinic();
    }

    public function test_new_patients_get_the_next_file_number_and_parent_names(): void
    {
        $first = $this->clinicAppointment->patient;
        $this->assertSame(1, $first->file_number);

        $res = $this->actingAs($this->receptionist)->postJson('/patients', [
            'full_name' => 'سارة', 'father_name' => 'محمد', 'mother_name' => 'فاطمة',
        ])->assertCreated()->assertJsonPath('data.father_name', 'محمد')->assertJsonPath('data.mother_name', 'فاطمة');
        $this->assertSame(2, Patient::find($res->json('data.id'))->file_number);

        // searchable by file number
        $this->actingAs($this->receptionist)->getJson('/patients/search?q=2')->assertOk()->assertJsonPath('data.0.full_name', 'سارة');
    }

    public function test_named_balances_split_the_total(): void
    {
        $patient = $this->clinicAppointment->patient;
        $account = $this->actingAs($this->admin)->postJson("/patients/{$patient->id}/accounts", ['name' => 'تقويم'])
            ->assertCreated()->json('data');

        // move the dental treatment (100,000) and its payment (50,000) to the named balance
        $record = TreatmentRecord::where('appointment_id', $this->clinicAppointment->id)->first();
        $this->actingAs($this->admin)->patchJson("/treatment-records/{$record->id}", ['patient_account_id' => $account['id']])->assertOk();
        $this->actingAs($this->admin)->patchJson("/payments/{$this->clinicPayment->id}", ['patient_account_id' => $account['id']])->assertOk();

        $balance = $this->actingAs($this->admin)->getJson("/patients/{$patient->id}/balance")->assertOk()->json('data');
        $this->assertEquals(100000, $balance['syp']); // total unchanged: 200,000 − 100,000
        $byId = collect($balance['by_account'])->keyBy(fn ($a) => $a['account_id'] ?? 'general');
        $this->assertEquals(50000, $byId[$account['id']]['syp']);
        $this->assertEquals(50000, $byId['general']['syp']);

        // a new payment straight onto the named balance
        $this->actingAs($this->admin)->postJson('/payments', [
            'appointment_id' => $this->clinicAppointment->id, 'amount' => 20000, 'currency' => 'SYP', 'patient_account_id' => $account['id'],
        ])->assertCreated();
        $balance = $this->actingAs($this->admin)->getJson("/patients/{$patient->id}/balance")->json('data');
        $this->assertEquals(30000, collect($balance['by_account'])->firstWhere('account_id', $account['id'])['syp']);

        // another patient's balance is refused
        $other = Patient::create(['full_name' => 'Other']);
        $foreign = $this->actingAs($this->admin)->postJson("/patients/{$other->id}/accounts", ['name' => 'x'])->json('data');
        $this->actingAs($this->admin)->patchJson("/payments/{$this->clinicPayment->id}", ['patient_account_id' => $foreign['id']])->assertStatus(422);

        // deleting the balance returns its items to the general balance
        $this->actingAs($this->admin)->deleteJson("/patient-accounts/{$account['id']}")->assertNoContent();
        $balance = $this->actingAs($this->admin)->getJson("/patients/{$patient->id}/balance")->json('data');
        $this->assertCount(1, $balance['by_account']);
        $this->assertEquals($balance['syp'], $balance['by_account'][0]['syp']);
    }

}
