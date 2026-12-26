#include "json.h"

#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>

namespace sd {

JsonValue JsonValue::makeBool(bool v) {
    JsonValue j;
    j.type_ = Type::Bool;
    j.bool_ = v;
    return j;
}

JsonValue JsonValue::makeNumber(double v) {
    JsonValue j;
    j.type_ = Type::Number;
    j.number_ = v;
    return j;
}

JsonValue JsonValue::makeString(std::string v) {
    JsonValue j;
    j.type_ = Type::String;
    j.string_ = static_cast<std::string&&>(v);
    return j;
}

JsonValue JsonValue::makeArray() {
    JsonValue j;
    j.type_ = Type::Array;
    return j;
}

JsonValue JsonValue::makeObject() {
    JsonValue j;
    j.type_ = Type::Object;
    return j;
}

void JsonValue::set(std::string key, JsonValue v) {
    for (size_t i = 0; i < keys_.size(); ++i) {
        if (keys_[i] == key) {
            values_[i] = static_cast<JsonValue&&>(v);
            return;
        }
    }
    keys_.push_back(static_cast<std::string&&>(key));
    values_.push_back(static_cast<JsonValue&&>(v));
}

const JsonValue* JsonValue::get(const char* key) const {
    if (type_ != Type::Object) return nullptr;
    for (size_t i = 0; i < keys_.size(); ++i) {
        if (keys_[i] == key) return &values_[i];
    }
    return nullptr;
}

namespace {

constexpr int kMaxDepth = 64;

struct Parser {
    const char* p;
    const char* end;
    std::string error;

    bool fail(const char* what) {
        if (error.empty()) error = what;
        return false;
    }

    void skipSpace() {
        while (p < end && (*p == ' ' || *p == '\t' || *p == '\n' || *p == '\r')) ++p;
    }

    bool literal(const char* word) {
        const size_t n = std::strlen(word);
        if (static_cast<size_t>(end - p) < n || std::memcmp(p, word, n) != 0) return fail("unexpected token");
        p += n;
        return true;
    }

    static void appendUtf8(std::string& out, unsigned cp) {
        if (cp < 0x80) {
            out += static_cast<char>(cp);
        } else if (cp < 0x800) {
            out += static_cast<char>(0xC0 | (cp >> 6));
            out += static_cast<char>(0x80 | (cp & 0x3F));
        } else if (cp < 0x10000) {
            out += static_cast<char>(0xE0 | (cp >> 12));
            out += static_cast<char>(0x80 | ((cp >> 6) & 0x3F));
            out += static_cast<char>(0x80 | (cp & 0x3F));
        } else {
            out += static_cast<char>(0xF0 | (cp >> 18));
            out += static_cast<char>(0x80 | ((cp >> 12) & 0x3F));
            out += static_cast<char>(0x80 | ((cp >> 6) & 0x3F));
            out += static_cast<char>(0x80 | (cp & 0x3F));
        }
    }

    bool hex4(unsigned& out) {
        if (end - p < 4) return fail("bad \\u escape");
        out = 0;
        for (int i = 0; i < 4; ++i) {
            const char c = *p++;
            out <<= 4;
            if (c >= '0' && c <= '9') out |= static_cast<unsigned>(c - '0');
            else if (c >= 'a' && c <= 'f') out |= static_cast<unsigned>(c - 'a' + 10);
            else if (c >= 'A' && c <= 'F') out |= static_cast<unsigned>(c - 'A' + 10);
            else return fail("bad \\u escape");
        }
        return true;
    }

    bool string(std::string& out) {
        ++p;  // opening quote
        while (p < end) {
            const char c = *p++;
            if (c == '"') return true;
            if (static_cast<unsigned char>(c) < 0x20) return fail("control character in string");
            if (c != '\\') {
                out += c;
                continue;
            }
            if (p >= end) break;
            const char e = *p++;
            switch (e) {
                case '"': out += '"'; break;
                case '\\': out += '\\'; break;
                case '/': out += '/'; break;
                case 'b': out += '\b'; break;
                case 'f': out += '\f'; break;
                case 'n': out += '\n'; break;
                case 'r': out += '\r'; break;
                case 't': out += '\t'; break;
                case 'u': {
                    unsigned cp = 0;
                    if (!hex4(cp)) return false;
                    if (cp >= 0xD800 && cp <= 0xDBFF) {
                        unsigned low = 0;
                        if (end - p < 6 || p[0] != '\\' || p[1] != 'u') return fail("lone surrogate");
                        p += 2;
                        if (!hex4(low) || low < 0xDC00 || low > 0xDFFF) return fail("lone surrogate");
                        cp = 0x10000 + ((cp - 0xD800) << 10) + (low - 0xDC00);
                    }
                    appendUtf8(out, cp);
                    break;
                }
                default:
                    return fail("bad escape");
            }
        }
        return fail("unterminated string");
    }

    bool number(JsonValue& out) {
        const char* start = p;
        if (p < end && *p == '-') ++p;
        while (p < end && ((*p >= '0' && *p <= '9') || *p == '.' || *p == 'e' || *p == 'E' || *p == '+' ||
                           *p == '-')) {
            ++p;
        }
        const std::string text(start, static_cast<size_t>(p - start));
        char* parsedEnd = nullptr;
        const double v = std::strtod(text.c_str(), &parsedEnd);
        if (text.empty() || parsedEnd != text.c_str() + text.size() || !std::isfinite(v)) return fail("bad number");
        out = JsonValue::makeNumber(v);
        return true;
    }

    bool value(JsonValue& out, int depth) {
        if (depth > kMaxDepth) return fail("nested too deeply");
        skipSpace();
        if (p >= end) return fail("unexpected end");
        const char c = *p;
        if (c == '{') {
            ++p;
            out = JsonValue::makeObject();
            skipSpace();
            if (p < end && *p == '}') {
                ++p;
                return true;
            }
            while (true) {
                skipSpace();
                if (p >= end || *p != '"') return fail("expected a key");
                std::string key;
                if (!string(key)) return false;
                skipSpace();
                if (p >= end || *p != ':') return fail("expected ':'");
                ++p;
                JsonValue member;
                if (!value(member, depth + 1)) return false;
                out.set(static_cast<std::string&&>(key), static_cast<JsonValue&&>(member));
                skipSpace();
                if (p < end && *p == ',') {
                    ++p;
                    continue;
                }
                if (p < end && *p == '}') {
                    ++p;
                    return true;
                }
                return fail("expected ',' or '}'");
            }
        }
        if (c == '[') {
            ++p;
            out = JsonValue::makeArray();
            skipSpace();
            if (p < end && *p == ']') {
                ++p;
                return true;
            }
            while (true) {
                JsonValue item;
                if (!value(item, depth + 1)) return false;
                out.push(static_cast<JsonValue&&>(item));
                skipSpace();
                if (p < end && *p == ',') {
                    ++p;
                    continue;
                }
                if (p < end && *p == ']') {
                    ++p;
                    return true;
                }
                return fail("expected ',' or ']'");
            }
        }
        if (c == '"') {
            std::string s;
            if (!string(s)) return false;
            out = JsonValue::makeString(static_cast<std::string&&>(s));
            return true;
        }
        if (c == 't') {
            out = JsonValue::makeBool(true);
            return literal("true");
        }
        if (c == 'f') {
            out = JsonValue::makeBool(false);
            return literal("false");
        }
        if (c == 'n') {
            out = JsonValue::makeNull();
            return literal("null");
        }
        return number(out);
    }
};

}  // namespace

bool parseJson(const char* text, size_t length, JsonValue& out, std::string* error) {
    Parser parser{text, text + length, {}};
    JsonValue v;
    bool ok = parser.value(v, 0);
    if (ok) {
        parser.skipSpace();
        if (parser.p != parser.end) ok = parser.fail("trailing characters");
    }
    if (!ok) {
        if (error) *error = parser.error;
        return false;
    }
    out = static_cast<JsonValue&&>(v);
    return true;
}

void appendJsonString(std::string& out, const std::string& s) {
    out += '"';
    for (const char ch : s) {
        const unsigned char c = static_cast<unsigned char>(ch);
        switch (c) {
            case '"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:
                if (c < 0x20) {
                    char buf[8];
                    std::snprintf(buf, sizeof buf, "\\u%04x", c);
                    out += buf;
                } else {
                    out += ch;
                }
        }
    }
    out += '"';
}

void JsonWriter::comma() {
    if (afterKey_) {
        afterKey_ = false;
        return;
    }
    if (!first_.empty()) {
        if (!first_.back()) out_ += ',';
        first_.back() = false;
    }
}

JsonWriter& JsonWriter::beginObject() {
    comma();
    out_ += '{';
    first_.push_back(true);
    return *this;
}

JsonWriter& JsonWriter::endObject() {
    out_ += '}';
    first_.pop_back();
    return *this;
}

JsonWriter& JsonWriter::beginArray() {
    comma();
    out_ += '[';
    first_.push_back(true);
    return *this;
}

JsonWriter& JsonWriter::endArray() {
    out_ += ']';
    first_.pop_back();
    return *this;
}

JsonWriter& JsonWriter::key(const char* k) {
    comma();
    appendJsonString(out_, k);
    out_ += ':';
    afterKey_ = true;
    return *this;
}

JsonWriter& JsonWriter::value(const std::string& v) {
    comma();
    appendJsonString(out_, v);
    return *this;
}

JsonWriter& JsonWriter::value(const char* v) { return value(std::string(v)); }

JsonWriter& JsonWriter::value(double v) { return number(v, 6); }

JsonWriter& JsonWriter::coordinate(double v) { return number(v, 10); }

JsonWriter& JsonWriter::number(double v, int digits) {
    comma();
    if (!std::isfinite(v)) {
        out_ += "null";
        return *this;
    }
    char buf[32];
    std::snprintf(buf, sizeof buf, "%.*g", digits, v);
    out_ += buf;
    return *this;
}

JsonWriter& JsonWriter::value(int v) {
    comma();
    out_ += std::to_string(v);
    return *this;
}

JsonWriter& JsonWriter::value(bool v) {
    comma();
    out_ += v ? "true" : "false";
    return *this;
}

JsonWriter& JsonWriter::null() {
    comma();
    out_ += "null";
    return *this;
}

}  // namespace sd
