package com.zamercad.offline;

import java.util.Locale;

final class ExportFilePolicy {
    private ExportFilePolicy() {}

    static boolean accepts(String name, String mimeType) {
        if (name == null || mimeType == null) return false;
        String lower = name.toLowerCase(Locale.ROOT);
        String mime = mimeType.split(";", 2)[0].trim().toLowerCase(Locale.ROOT);
        return ("application/pdf".equals(mime) && lower.endsWith(".pdf"))
            || ("application/dxf".equals(mime) && lower.endsWith(".dxf"))
            || ("application/acad".equals(mime) && lower.endsWith(".dwg"))
            || ("application/zip".equals(mime) && lower.endsWith(".zip"))
            || ("application/json".equals(mime) && lower.endsWith(".zamer"))
            || ("text/csv".equals(mime) && lower.endsWith(".csv"));
    }
}
