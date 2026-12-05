<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A named balance of a patient (e.g. "تقويم – د. سامر"). Treatment records and
 * payments may point at one; those that don't form the general balance.
 */
class PatientAccount extends Model
{
    use HasUuids;

    protected $fillable = ['patient_id', 'name', 'notes'];

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }
}
