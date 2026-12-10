# Music setup (v312)
Enable Firebase Storage on the existing project (billing may be required). Deploy the included Firestore rules. Merge the following match into your existing Cloud Storage rules inside `match /b/{bucket}/o { ... }`; do not replace unrelated rules. Ensure no overlapping broad rule grants access to staffMusic. Each library is private to the signed-in account.

```
match /staffMusic/{uid}/{songId} {
  allow read, delete: if request.auth != null && request.auth.uid == uid;
  allow create, update: if request.auth != null && request.auth.uid == uid
    && request.resource.size <= 50 * 1024 * 1024
    && request.resource.contentType.matches('audio/.*');
}
```

Trim is nondestructive playback metadata; the original file is retained. Browser background throttling may delay trim boundaries or playlist transitions. Download URLs are bearer URLs; don't share them. No YouTube downloader is included. Upload only audio you have permission to use. Test upload, playback, trim, playlist progression, navigation, and logout on target devices. Existing legacy music data is not migrated.
