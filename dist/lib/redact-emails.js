const EMAIL_RE = /(?<![A-Za-z0-9._%+-])([.%+-]*)[A-Za-z0-9_][A-Za-z0-9._%+-]*@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
export function redactEmails(value) {
    return value.replace(EMAIL_RE, "$1[redacted-email]");
}
