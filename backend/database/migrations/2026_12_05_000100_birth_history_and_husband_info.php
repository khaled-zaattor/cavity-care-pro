<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * 2026-12-05 requests from the clinic:
 *  - السجل الطبي (gynecology): عدد القيصريات، عدد الولادات الطبيعية، تاريخ آخر ولادة
 *  - patients: optional free-text husband information (معلومات الزوج)
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('patient_gynecology_profiles', function (Blueprint $table) {
            $table->unsignedSmallInteger('cesarean_births')->nullable()->after('preterm_births'); // عدد القيصريات
            $table->unsignedSmallInteger('natural_births')->nullable()->after('cesarean_births'); // عدد الولادات الطبيعية
            $table->date('last_birth_date')->nullable()->after('natural_births');                 // تاريخ آخر ولادة
        });

        Schema::table('patients', function (Blueprint $table) {
            $table->text('husband_info')->nullable()->after('mother_name');
        });
    }

    public function down(): void
    {
        Schema::table('patients', function (Blueprint $table) {
            $table->dropColumn('husband_info');
        });
        Schema::table('patient_gynecology_profiles', function (Blueprint $table) {
            $table->dropColumn(['cesarean_births', 'natural_births', 'last_birth_date']);
        });
    }
};
