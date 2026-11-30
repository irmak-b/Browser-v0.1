package dev.browsercore.mobile;

import java.util.List;

final class DatabaseService {
    record RecordInput(String label, String value) {}
    record Record(String id, String label, String value) {}

    private DatabaseService() {}

    // Integration points for the authenticated backend. Null means disconnected.
    static List<Record> fetchDatabaseRecords() { return null; }
    static Record addDatabaseRecord(RecordInput exampleRecord) { return null; }
}
