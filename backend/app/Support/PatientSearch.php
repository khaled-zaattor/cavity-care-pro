<?php

namespace App\Support;

use Illuminate\Database\Eloquent\Builder;

/**
 * Patient search used by every patient picker and list (2026-12-03).
 *
 * - Arabic spelling variants match: أ/إ/آ = ا, ة = ه, ى = ي, ؤ = و, ئ = ي,
 *   without diacritics or tatweel ("أحمد" finds "احمد", "فاطمه" finds "فاطمة").
 * - Every word must match somewhere in the name, in any order
 *   ("علي محمد" finds "محمد حسن علي").
 * - Phone numbers match on their digits, with or without the leading 0 or
 *   the +963 prefix; an all-digit query also matches the file number.
 * - Results are ranked: exact name, then name starting with the query, then
 *   any word starting with it, then the rest.
 */
final class PatientSearch
{
    private const FROM = ['أ', 'إ', 'آ', 'ٱ', 'ة', 'ى', 'ؤ', 'ئ'];

    private const TO = ['ا', 'ا', 'ا', 'ا', 'ه', 'ي', 'و', 'ي'];

    public static function normalize(string $text): string
    {
        $text = preg_replace('/[\x{064B}-\x{065F}\x{0670}\x{0640}]/u', '', $text) ?? $text; // diacritics, tatweel
        $text = str_replace(self::FROM, self::TO, $text);

        return trim(preg_replace('/\s+/u', ' ', mb_strtolower($text)) ?? $text);
    }

    /** SQL expression: the column normalized the same way as normalize(). */
    private static function sqlNormalized(string $column): string
    {
        $expr = "LOWER($column)";
        foreach ([...array_map(null, self::FROM, self::TO), ['ـ', '']] as [$from, $to]) {
            $expr = "REPLACE($expr, '$from', '$to')";
        }

        return $expr;
    }

    public static function apply(Builder $query, string $raw, string $table = 'patients', bool $rank = true): Builder
    {
        $q = self::normalize($raw);
        if ($q === '') {
            return $query;
        }
        $name = self::sqlNormalized("$table.full_name");
        $words = array_values(array_filter(explode(' ', $q), fn ($w) => $w !== ''));
        $digits = preg_replace('/\D/', '', $raw) ?? '';
        $phoneDigits = ltrim(preg_replace('/^(00963|963)/', '', $digits) ?? $digits, '0');
        $onlyDigits = $digits !== '' && preg_match('/^[\d\s+()-]+$/', trim($raw));

        $query->where(function (Builder $w) use ($name, $words, $table, $phoneDigits, $onlyDigits, $digits) {
            $w->where(function (Builder $n) use ($name, $words) {
                foreach ($words as $word) {
                    $n->whereRaw("$name LIKE ?", ['%'.self::escapeLike($word).'%']);
                }
            });
            if ($onlyDigits && strlen($phoneDigits) >= 2) {
                $phone = "REPLACE(REPLACE(REPLACE($table.phone_number, ' ', ''), '-', ''), '+', '')";
                $w->orWhereRaw("$phone LIKE ?", ['%'.$phoneDigits.'%']);
            }
            if ($onlyDigits && ctype_digit($digits) && strlen($digits) <= 9) {
                $w->orWhere("$table.file_number", (int) $digits);
            }
        });

        if (! $rank) {
            return $query;
        }

        // ranking (lower = better)
        $like = self::escapeLike($q);
        $query->orderByRaw(
            "CASE WHEN $name = ? THEN 0 WHEN $name LIKE ? THEN 1 WHEN $name LIKE ? THEN 2 ELSE 3 END",
            [$q, $like.'%', '% '.$like.'%']
        );

        return $query;
    }

    private static function escapeLike(string $s): string
    {
        return addcslashes($s, '%_\\');
    }
}
