export function toNullableString(value) {
    return value === '\\N' ? null : value;
}

export function toNullableNumber(value) {
    return value === '\\N' ? null : Number(value);
}

export function toNullableBoolean(value) {
    return value === '\\N' ? null : value === '1';
}

export function toArray(value, separator = ',') {
    return value === '\\N' ? [] : value.split(separator);
}