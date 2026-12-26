// Minimal JSON for the module: parse take files and commands, write status. No exceptions (the
// MSFS WASM build has them off). Not a general-purpose library: inputs are small (< 2 MB) and
// nesting is limited to 64 levels.
#pragma once

#include <cstddef>
#include <string>
#include <vector>

namespace sd {

class JsonValue {
public:
    enum class Type { Null, Bool, Number, String, Array, Object };

    Type type() const { return type_; }
    bool isNull() const { return type_ == Type::Null; }
    bool isBool() const { return type_ == Type::Bool; }
    bool isNumber() const { return type_ == Type::Number; }
    bool isString() const { return type_ == Type::String; }
    bool isArray() const { return type_ == Type::Array; }
    bool isObject() const { return type_ == Type::Object; }

    bool asBool(bool fallback = false) const { return isBool() ? bool_ : fallback; }
    double asNumber(double fallback = 0.0) const { return isNumber() ? number_ : fallback; }
    const std::string& asString() const { return string_; }

    /** Array items (empty unless an array). */
    const std::vector<JsonValue>& items() const { return items_; }
    /** Object member by key, or nullptr (also when not an object). */
    const JsonValue* get(const char* key) const;
    size_t memberCount() const { return keys_.size(); }

    static JsonValue makeNull() { return JsonValue(); }
    static JsonValue makeBool(bool v);
    static JsonValue makeNumber(double v);
    static JsonValue makeString(std::string v);
    static JsonValue makeArray();
    static JsonValue makeObject();
    void push(JsonValue v) { items_.push_back(static_cast<JsonValue&&>(v)); }
    void set(std::string key, JsonValue v);

private:
    Type type_ = Type::Null;
    bool bool_ = false;
    double number_ = 0.0;
    std::string string_;
    std::vector<JsonValue> items_;
    // Members as two parallel vectors (keeps the type complete-safe and the order of the file).
    std::vector<std::string> keys_;
    std::vector<JsonValue> values_;
};

/** Parses `length` bytes of UTF-8 JSON. On failure returns false and describes why in `error`. */
bool parseJson(const char* text, size_t length, JsonValue& out, std::string* error);

/** Appends JSON to a string: objects and arrays with commas handled. */
class JsonWriter {
public:
    explicit JsonWriter(std::string& out) : out_(out) {}
    JsonWriter& beginObject();
    JsonWriter& endObject();
    JsonWriter& beginArray();
    JsonWriter& endArray();
    JsonWriter& key(const char* k);
    JsonWriter& value(const std::string& v);
    JsonWriter& value(const char* v);
    JsonWriter& value(double v);
    /** For latitudes and longitudes: ten digits, about a centimetre (`value` keeps six, about 10 m). */
    JsonWriter& coordinate(double v);
    JsonWriter& value(int v);
    JsonWriter& value(bool v);
    JsonWriter& null();
    template <typename T>
    JsonWriter& kv(const char* k, T v) {
        key(k);
        return value(v);
    }

private:
    JsonWriter& number(double v, int digits);
    void comma();
    std::string& out_;
    std::vector<bool> first_;  // per open container: no item written yet
    bool afterKey_ = false;
};

void appendJsonString(std::string& out, const std::string& s);

}  // namespace sd
