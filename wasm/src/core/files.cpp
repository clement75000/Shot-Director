#include "files.h"

#include <algorithm>

namespace sd {

namespace {

bool endsWith(const std::string& s, const char* suffix, bool anyCase) {
    std::string tail(suffix);
    if (s.size() < tail.size()) return false;
    std::string end = s.substr(s.size() - tail.size());
    if (anyCase) {
        for (char& c : end) {
            if (c >= 'A' && c <= 'Z') c = static_cast<char>(c - 'A' + 'a');
        }
    }
    return end == tail;
}

}  // namespace

bool isExportName(const std::string& name) {
    size_t extension = 0;
    if (endsWith(name, ".sdtake", false) || endsWith(name, ".sdpack", false)) extension = 7;
    if (endsWith(name, ".sdfit", false)) extension = 6;
    if (endsWith(name, ".sdviews", false)) extension = 8;
    if (extension == 0 || name.size() <= extension) return false;
    const size_t stem = name.size() - extension;
    if (stem > 64) return false;
    for (size_t i = 0; i < stem; ++i) {
        const char c = name[i];
        const bool ok = (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || (c == '-' && i > 0);
        if (!ok) return false;
    }
    return true;
}

bool isTakeFileName(const std::string& name) {
    return endsWith(name, ".sdtake", true) || endsWith(name, ".sdpack", true) || endsWith(name, ".sdfit", true) ||
           endsWith(name, ".sdviews", true);
}

bool listTakeFiles(Folder& folder, const char* dir, std::vector<std::string>& names) {
    names.clear();
    std::vector<std::string> all;
    if (!folder.ensureDir(dir) || !folder.listFiles(dir, all)) return false;
    for (const std::string& name : all) {
        if (isTakeFileName(name)) names.push_back(name);
    }
    std::sort(names.begin(), names.end());
    return true;
}

bool readInbox(Folder& folder, std::vector<InboxFile>& files, std::vector<SkippedFile>& skipped) {
    files.clear();
    skipped.clear();
    if (!folder.ensureDir(kInboxDir)) return false;
    std::vector<std::string> names;
    if (!folder.listFiles(kInboxDir, names)) return false;
    std::sort(names.begin(), names.end());
    size_t total = 0;
    for (const std::string& name : names) {
        if (!isTakeFileName(name)) continue;
        std::string text;
        if (!folder.readFile(std::string(kInboxDir) + "/" + name, kMaxFileBytes, text)) {
            skipped.push_back(SkippedFile{name, "Too large or unreadable."});
            continue;
        }
        if (total + text.size() > kMaxInboxBytes) {
            skipped.push_back(SkippedFile{name, "Too much at once: import again for the rest."});
            continue;
        }
        total += text.size();
        files.push_back(InboxFile{name, static_cast<std::string&&>(text)});
    }
    return true;
}

}  // namespace sd
