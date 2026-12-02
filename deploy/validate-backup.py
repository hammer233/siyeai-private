import sys
import tarfile
from pathlib import Path, PurePosixPath


def extract_backup(source, destination):
    allowed = {"config", "data", "plugins", "backups"}
    with tarfile.open(source, "r:gz") as archive:
        members = archive.getmembers()
        names = set()
        for member in members:
            path = PurePosixPath(member.name)
            if (
                not path.parts
                or path.is_absolute()
                or ".." in path.parts
                or path.parts[0] not in allowed
                or not (member.isdir() or member.isreg())
                or path in names
            ):
                raise ValueError(f"Unexpected archive entry: {member.name}")
            if len(path.parts) == 1 and not member.isdir():
                raise ValueError(f"Expected a directory: {member.name}")
            names.add(path)
        if not {PurePosixPath(name) for name in allowed}.issubset(names) or PurePosixPath("config/config.yaml") not in names:
            raise ValueError("Required backup paths are missing")
        archive.extractall(destination, members=members, filter="data")


if __name__ == "__main__":
    extract_backup(sys.argv[1], Path(sys.argv[2]))
