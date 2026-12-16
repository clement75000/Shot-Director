// Take (and fit profile) files in the module's work folder (docs/take-format.md, "Files"): Exports, where the panel
// saves takes for the player to share, and Inbox, where the player drops files to import. The
// module only moves text: the panel checks the files with the format's own parser.
#pragma once

#include <cstddef>
#include <string>
#include <vector>

namespace sd {

constexpr const char* kExportsDir = "Exports";
constexpr const char* kInboxDir = "Inbox";
/** Largest file read or written, in bytes: the size the format's parser accepts. */
constexpr size_t kMaxFileBytes = 2000000;
/** Most Inbox text sent in one reply, in bytes (the rest waits for the next import). */
constexpr size_t kMaxInboxBytes = 4000000;

/** The work folder, as the module sees it (tests use one in memory). Paths are relative to it. */
class Folder {
public:
    virtual ~Folder() = default;
    /** Makes the folder if it isn't there; false when it can't be made. */
    virtual bool ensureDir(const std::string& dir) = 0;
    virtual bool writeFile(const std::string& path, const std::string& text) = 0;
    /** The names of the files in `dir` (not its folders); false when it can't be read. */
    virtual bool listFiles(const std::string& dir, std::vector<std::string>& names) = 0;
    /** Reads a whole file of at most `maxBytes`; false when it is missing, unreadable or larger. */
    virtual bool readFile(const std::string& path, size_t maxBytes, std::string& text) = 0;
};

/**
 * A file name the panel may write: a take id (`a-z`, `0-9`, `-`, 1-64) then `.sdtake`, `.sdpack`,
 * `.sdfit` or `.sdviews`.
 */
bool isExportName(const std::string& name);

/** A file the Inbox imports: ends in `.sdtake`, `.sdpack`, `.sdfit` or `.sdviews`, in any case. */
bool isTakeFileName(const std::string& name);

struct InboxFile {
    std::string name;
    std::string text;
};
struct SkippedFile {
    std::string name;
    std::string error;
};

/** Reads the Inbox's take files, in name order, within the size limits. False if no Inbox. */
bool readInbox(Folder& folder, std::vector<InboxFile>& files, std::vector<SkippedFile>& skipped);

/** The take files in `dir` (made if missing), sorted by name, without reading them. */
bool listTakeFiles(Folder& folder, const char* dir, std::vector<std::string>& names);

}  // namespace sd
