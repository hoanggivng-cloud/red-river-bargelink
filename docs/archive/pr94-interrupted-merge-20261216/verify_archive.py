"""Verify the historical snapshot without extracting or executing its contents."""
import hashlib
import json
from pathlib import Path
import zipfile


def main():
    root = Path(__file__).resolve().parent
    manifest = json.loads((root / 'manifest.json').read_text(encoding='utf-8'))
    archive_path = root / manifest['archive']
    if hashlib.sha256(archive_path.read_bytes()).hexdigest() != manifest['archive_sha256']:
        raise ValueError('Archive SHA-256 mismatch')
    records = manifest['files']
    if len(records) != manifest['file_count']:
        raise ValueError('Manifest file count mismatch')
    expected = [record['path'] for record in records]
    if len(set(expected)) != len(expected):
        raise ValueError('Duplicate manifest paths')
    with zipfile.ZipFile(archive_path) as archive:
        if archive.namelist() != expected or archive.testzip() is not None:
            raise ValueError('Archive entries or CRC mismatch')
        for record in records:
            data = archive.read(record['path'])
            if len(data) != record['size_bytes']:
                raise ValueError(f"Size mismatch: {record['path']}")
            if hashlib.sha256(data).hexdigest() != record['sha256']:
                raise ValueError(f"SHA-256 mismatch: {record['path']}")
            blob = hashlib.sha1(f'blob {len(data)}\0'.encode() + data).hexdigest()
            if blob != record['git_blob']:
                raise ValueError(f"Git blob mismatch: {record['path']}")
    print(f"Verified {len(records)} historical files; no files extracted or executed.")


if __name__ == '__main__':
    main()
