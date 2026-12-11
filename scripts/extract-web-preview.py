import pathlib
import shutil
import stat
import sys
import zipfile

MAX_SIZE = 512 * 1024 * 1024
MAX_FILES = 50000

archive_path, destination = sys.argv[1:]
with zipfile.ZipFile(archive_path) as archive:
    entries = archive.infolist()
    if len(entries) > MAX_FILES or sum(entry.file_size for entry in entries) > MAX_SIZE:
        raise ValueError("Preview artifact exceeds the extraction limit")

    seen = set()
    for entry in entries:
        path = pathlib.PurePosixPath(entry.filename)
        file_type = stat.S_IFMT(entry.external_attr >> 16)
        if (
            path.is_absolute()
            or ".." in path.parts
            or "\\" in entry.filename
            or path in seen
            or file_type not in (0, stat.S_IFREG, stat.S_IFDIR)
        ):
            raise ValueError(f"Unsafe preview artifact entry: {entry.filename}")
        seen.add(path)

    for entry in entries:
        target = pathlib.Path(destination).joinpath(*pathlib.PurePosixPath(entry.filename).parts)
        if entry.is_dir():
            target.mkdir(parents=True, exist_ok=True)
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            with archive.open(entry) as source, target.open("xb") as output:
                shutil.copyfileobj(source, output)
