<?php

namespace Tests\Feature;

use App\Models\Patient;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsClinic;
use Tests\TestCase;

/** 2026-12-03: one search for every patient picker. */
class PatientSearchTest extends TestCase
{
    use BuildsClinic, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildClinic();
        Patient::create(['full_name' => 'احمد محمد العلي', 'phone_number' => '+963991273680']);
        Patient::create(['full_name' => 'فاطمة حسن', 'phone_number' => '0944111222']);
        Patient::create(['full_name' => 'مصطفى أحمد']);
    }

    private function names(string $q): array
    {
        return collect($this->actingAs($this->receptionist)->getJson('/patients/search?q='.urlencode($q))->assertOk()->json('data'))
            ->pluck('full_name')->all();
    }

    public function test_arabic_spelling_variants_match(): void
    {
        $this->assertEqualsCanonicalizing(['احمد محمد العلي', 'مصطفى أحمد'], $this->names('أحمد'));
        $this->assertSame(['فاطمة حسن'], $this->names('فاطمه'));
        $this->assertSame(['مصطفى أحمد'], $this->names('مصطفي'));
    }

    public function test_words_match_in_any_order_and_best_match_first(): void
    {
        $this->assertSame(['احمد محمد العلي'], $this->names('العلي احمد'));
        // the name starting with the query comes before the one only containing it
        $this->assertSame(['احمد محمد العلي', 'مصطفى أحمد'], $this->names('احمد'));
    }

    public function test_phone_with_or_without_prefix_and_file_number(): void
    {
        $this->assertSame(['احمد محمد العلي'], $this->names('0991273680'));
        $this->assertSame(['فاطمة حسن'], $this->names('+963 944 111'));
        $fatima = Patient::where('full_name', 'فاطمة حسن')->first();
        $this->assertContains('فاطمة حسن', $this->names((string) $fatima->file_number));
    }

    public function test_patients_list_and_appointment_filter_use_it_too(): void
    {
        $list = collect($this->actingAs($this->receptionist)->getJson('/patients?search='.urlencode('فاطمه'))->assertOk()->json('data'))->pluck('full_name');
        $this->assertSame(['فاطمة حسن'], $list->all());

        $this->actingAs($this->admin)->getJson('/appointments?patient_name='.urlencode('shared'))->assertOk()->assertJsonCount(2, 'data');
    }
}
