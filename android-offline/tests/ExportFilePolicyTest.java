package com.zamercad.offline;

public final class ExportFilePolicyTest {
    public static void main(String[] args) {
        String[][] formats = {{"pdf", "application/pdf"}, {"dxf", "application/dxf"},
            {"dwg", "application/acad"}, {"zip", "application/zip"}, {"zamer", "application/json"}, {"csv", "text/csv"}};
        for (String[] format : formats) {
            check(ExportFilePolicy.accepts("Ведомость." + format[0], format[1]));
            check(!ExportFilePolicy.accepts("Ведомость." + format[0] + ".apk", format[1]));
        }
        check(ExportFilePolicy.accepts("ROOMS.CSV", "text/csv;charset=utf-8"));
        check(!ExportFilePolicy.accepts("plan.csv", "application/json"));
        check(!ExportFilePolicy.accepts("plan.zamer", "text/csv"));
        check(!ExportFilePolicy.accepts("plan.apk", "text/csv"));
        check(!ExportFilePolicy.accepts(null, "text/csv"));
        check(!ExportFilePolicy.accepts("rooms.csv", null));
        System.out.println("ExportFilePolicy: 18 checks passed");
    }
    private static void check(boolean condition) { if (!condition) throw new AssertionError(); }
}
