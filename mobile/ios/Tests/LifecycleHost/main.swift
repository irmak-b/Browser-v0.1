func expect(_ condition: @autoclosure () -> Bool, _ name: String) {
    guard condition() else { fatalError("FAIL: \(name)") }
}

expect(TabRetentionPolicy.reclaimCount(retained: 0, pressure: false) == 0, "blank tabs")
expect(TabRetentionPolicy.reclaimCount(retained: 4, pressure: false) == 0, "normal warm limit")
expect(TabRetentionPolicy.reclaimCount(retained: 7, pressure: false) == 3, "above warm limit")
expect(TabRetentionPolicy.reclaimCount(retained: 4, pressure: true) == 4, "pressure evaluates all eligible background views")
expect(TabRetentionPolicy.reclaimCount(retained: 1, pressure: true) == 1, "last view can be idle when foreground is blank")
expect(TabRetentionPolicy.oldestFirst([12, 3, 5, 3]) == [1, 3, 2, 0], "oldest last-use time first")
expect(TabRetentionPolicy.oldestFirst([]).isEmpty, "empty candidates")
print("Tab retention policy passed")
