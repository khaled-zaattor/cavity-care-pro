<?php

namespace App\Policies;

use Illuminate\Database\Eloquent\Model;

class AppointmentTreatmentStepPolicy extends ClinicPolicy
{
    protected string $resource = 'appointment_treatment_steps';

    protected string $scope = 'books';

    protected function doctorIdOf(Model $model): ?string
    {
        return $model->appointment?->doctor_id;
    }

    protected function specialtyIdOf(Model $model): ?string
    {
        return $model->appointment?->specialty_id;
    }
}
