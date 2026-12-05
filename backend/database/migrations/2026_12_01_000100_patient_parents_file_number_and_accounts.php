<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * 2026-12-01 requests from the clinic:
 *  - patients: optional father / mother name (اسم الأب / اسم الأم)
 *  - patients.file_number: one number per patient shared by all their
 *    specialty files (الإضبارة النسائية / السنية …), numbered by creation date
 *  - named balances per patient (patient_accounts). A treatment record or a
 *    payment may belong to one; NULL = the general balance (الرصيد العام).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('patients', function (Blueprint $table) {
            $table->string('father_name')->nullable()->after('full_name');
            $table->string('mother_name')->nullable()->after('father_name');
            $table->unsignedInteger('file_number')->nullable()->unique()->after('id');
        });

        // Number existing patients (deleted ones too, so numbers never move) by creation order.
        $n = 0;
        DB::table('patients')->orderBy('created_at')->orderBy('id')->select('id')
            ->chunk(1000, function ($rows) use (&$n) {
                foreach ($rows as $r) {
                    DB::table('patients')->where('id', $r->id)->update(['file_number' => ++$n]);
                }
            });

        Schema::create('patient_accounts', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('patient_id')->constrained('patients')->cascadeOnDelete();
            $table->string('name');
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->index('patient_id');
        });

        foreach (['treatment_records', 'payments'] as $t) {
            Schema::table($t, function (Blueprint $table) {
                $table->foreignUuid('patient_account_id')->nullable()->constrained('patient_accounts')->nullOnDelete();
            });
        }
    }

    public function down(): void
    {
        foreach (['treatment_records', 'payments'] as $t) {
            Schema::table($t, function (Blueprint $table) {
                $table->dropConstrainedForeignId('patient_account_id');
            });
        }
        Schema::dropIfExists('patient_accounts');
        Schema::table('patients', function (Blueprint $table) {
            $table->dropUnique(['file_number']);
            $table->dropColumn(['father_name', 'mother_name', 'file_number']);
        });
    }
};
