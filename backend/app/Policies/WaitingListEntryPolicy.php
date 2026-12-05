<?php

namespace App\Policies;

use App\Models\User;
use App\Support\DoctorBooks;
use Illuminate\Database\Eloquent\Model;

class WaitingListEntryPolicy extends ClinicPolicy
{
    protected string $resource = 'waiting_list';

    protected string $scope = 'none';

    /** Other specialties' waiting patients are off limits to a doctor. */
    protected function inScope(User $user, Model $model): bool
    {
        return ! $model->exists
            || DoctorBooks::for($user)->canSeeWaitingEntry($model->doctor_id, $model->appointment?->specialty_id);
    }
}
