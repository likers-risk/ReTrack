<?php

namespace App\Services;

use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Saves product and profile photos.
 *
 * - Online (CLOUDINARY_URL is set on Render): photos go to Cloudinary and are kept forever,
 *   even when the server restarts. The database stores the full https:// address.
 * - On your laptop (no CLOUDINARY_URL): photos are saved in storage/app/public as before.
 */
class ImageStorage
{
    /** Save an uploaded photo and return what to store in the database. */
    public static function store(UploadedFile $file, string $folder = 'images'): string
    {
        $cloud = static::cloudinary();
        if (!$cloud) {
            return $file->store($folder, 'public');
        }

        $timestamp = time();
        $params = ['folder' => "retrack/{$folder}", 'timestamp' => $timestamp];
        ksort($params);
        $toSign = collect($params)->map(fn ($v, $k) => "{$k}={$v}")->implode('&');
        $signature = sha1($toSign . $cloud['secret']);

        try {
            $response = Http::timeout(30)
                ->attach('file', file_get_contents($file->getRealPath()), $file->getClientOriginalName() ?: 'photo.jpg')
                ->post("https://api.cloudinary.com/v1_1/{$cloud['name']}/image/upload", $params + [
                    'api_key' => $cloud['key'],
                    'signature' => $signature,
                ]);
        } catch (\Throwable $e) {
            report($e);
            static::fail();
        }

        $url = $response->json('secure_url');
        if (!$response->successful() || !$url) {
            report(new RuntimeException('Cloudinary upload failed: ' . $response->body()));
            static::fail();
        }

        return $url;
    }

    /** Stop the request with a clear message (nothing else is saved). */
    private static function fail(): never
    {
        throw new HttpResponseException(response()->json([
            'message' => 'Could not save the photo right now. Please try again, or save without a photo.',
        ], 502));
    }

    /** Full web address for a stored photo (works for old local photos and Cloudinary photos). */
    public static function url(?string $stored): ?string
    {
        if (!$stored) {
            return null;
        }
        return str_starts_with($stored, 'http') ? $stored : asset('storage/' . $stored);
    }

    /** Reads CLOUDINARY_URL = cloudinary://API_KEY:API_SECRET@CLOUD_NAME */
    private static function cloudinary(): ?array
    {
        $url = config('services.cloudinary.url');
        if (!$url) {
            return null;
        }
        $parts = parse_url(trim($url));
        if (($parts['scheme'] ?? '') !== 'cloudinary' || empty($parts['user']) || empty($parts['pass']) || empty($parts['host'])) {
            throw new RuntimeException('CLOUDINARY_URL is not in the form cloudinary://API_KEY:API_SECRET@CLOUD_NAME');
        }
        return [
            'key' => urldecode($parts['user']),
            'secret' => urldecode($parts['pass']),
            'name' => $parts['host'],
        ];
    }
}
