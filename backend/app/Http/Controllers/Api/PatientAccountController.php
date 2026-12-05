<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Patient;
use App\Models\PatientAccount;
use App\Models\Payment;
use App\Models\TreatmentRecord;
use App\Support\Activity;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Named balances of a patient (أرصدة المريض). Each one has its own SYP and
 * USD balance (charges − payments that point at it); the rest is the general
 * balance. The totals are in GET /patients/{id}/balance.
 */
class PatientAccountController extends Controller
{
    /** GET /patients/{patient}/accounts */
    public function index(Patient $patient): JsonResponse
    {
        $this->authorize('view', $patient);

        return response()->json(['data' => $patient->accounts()->orderBy('created_at')->get()]);
    }

    /** POST /patients/{patient}/accounts {name, notes?} */
    public function store(Request $request, Patient $patient): JsonResponse
    {
        $this->authorize('view', $patient);
        $this->authorizeMoney($request);
        $data = $this->validated($request);
        $account = $patient->accounts()->create($data);
        Activity::log('created', 'patient', $patient->id, "أضاف رصيداً باسم «{$account->name}» للمريض {$patient->full_name}");

        return response()->json(['data' => $account], 201);
    }

    /** PATCH /patient-accounts/{account} {name?, notes?} */
    public function update(Request $request, PatientAccount $account): JsonResponse
    {
        $this->authorize('view', $account->patient);
        $this->authorizeMoney($request);
        $account->update($this->validated($request, true));

        return response()->json(['data' => $account]);
    }

    /** DELETE /patient-accounts/{account} — its treatments and payments go back to the general balance. */
    public function destroy(Request $request, PatientAccount $account): JsonResponse
    {
        $this->authorize('view', $account->patient);
        $this->authorizeMoney($request);
        TreatmentRecord::withTrashed()->where('patient_account_id', $account->id)->update(['patient_account_id' => null]);
        Payment::withTrashed()->where('patient_account_id', $account->id)->update(['patient_account_id' => null]);
        $account->delete();

        return response()->json(null, 204);
    }

    /** Whoever records treatments or payments may manage the named balances. */
    private function authorizeMoney(Request $request): void
    {
        $user = $request->user();
        abort_unless($user->can('create', Payment::class) || $user->can('create', TreatmentRecord::class), 403, 'ليس لديك صلاحية إدارة الأرصدة');
    }

    private function validated(Request $request, bool $partial = false): array
    {
        return $request->validate([
            'name' => [$partial ? 'sometimes' : 'required', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);
    }
}
