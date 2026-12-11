param(
    [Parameter(Mandatory)][string]$Executable,
    [Parameter(Mandatory)][string]$Icon
)

$ErrorActionPreference = 'Stop'

if (-not ('WizuardIconResources' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;

public static class WizuardIconResources
{
    private static readonly IntPtr Icon = new IntPtr(3);
    private static readonly IntPtr Group = new IntPtr(14);

    private delegate bool ResourceName(IntPtr module, IntPtr type, IntPtr name, IntPtr context);
    private delegate bool ResourceLanguage(IntPtr module, IntPtr type, IntPtr name, ushort language, IntPtr context);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr LoadLibraryEx(string file, IntPtr reserved, uint flags);
    [DllImport("kernel32.dll")]
    private static extern bool FreeLibrary(IntPtr module);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool EnumResourceNames(IntPtr module, IntPtr type, ResourceName callback, IntPtr context);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool EnumResourceLanguages(IntPtr module, IntPtr type, IntPtr name, ResourceLanguage callback, IntPtr context);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr BeginUpdateResource(string file, bool deleteExisting);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool UpdateResource(IntPtr update, IntPtr type, IntPtr name, ushort language, byte[] data, uint size);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool EndUpdateResource(IntPtr update, bool discard);

    private static SortedSet<int> ResourceIds(IntPtr module, IntPtr type)
    {
        var ids = new SortedSet<int>();
        if (!EnumResourceNames(module, type, (m, t, name, context) => {
            long id = name.ToInt64();
            if (id > 0 && id <= ushort.MaxValue) ids.Add((int)id);
            return true;
        }, IntPtr.Zero)) throw new Win32Exception();
        return ids;
    }

    public static void Replace(string executable, string iconFile)
    {
        var icon = File.ReadAllBytes(iconFile);
        int count = icon.Length >= 6 ? BitConverter.ToUInt16(icon, 4) : 0;
        int directoryEnd = 6 + count * 16;
        if (count == 0 || directoryEnd > icon.Length || BitConverter.ToUInt32(icon, 0) != 0x10000)
            throw new InvalidDataException("Invalid Wizuard icon directory.");

        // Read the primary group from the copied Electron executable without loading its code.
        var module = LoadLibraryEx(executable, IntPtr.Zero, 0x22);
        if (module == IntPtr.Zero) throw new Win32Exception();
        int groupId;
        SortedSet<int> usedIds;
        var languages = new List<ushort>();
        try {
            var groups = ResourceIds(module, Group);
            if (groups.Count == 0) throw new InvalidDataException("Electron's primary icon group was not found.");
            groupId = groups.Min;
            usedIds = ResourceIds(module, Icon);
            if (!EnumResourceLanguages(module, Group, new IntPtr(groupId), (m, t, n, language, context) => {
                languages.Add(language);
                return true;
            }, IntPtr.Zero)) throw new Win32Exception();
        } finally { FreeLibrary(module); }

        var icons = new Dictionary<int, byte[]>();
        var group = new byte[6 + count * 14];
        Array.Copy(icon, group, 6);
        int nextId = 1;
        for (int index = 0; index < count; index++) {
            int entry = 6 + index * 16;
            int length = BitConverter.ToInt32(icon, entry + 8);
            int offset = BitConverter.ToInt32(icon, entry + 12);
            if (offset < directoryEnd || length <= 0 || length > icon.Length - offset)
                throw new InvalidDataException("Invalid Wizuard icon data.");
            while (usedIds.Contains(nextId)) nextId++;
            if (nextId > ushort.MaxValue) throw new InvalidDataException("The executable has no free icon IDs.");
            int groupEntry = 6 + index * 14;
            Array.Copy(icon, entry, group, groupEntry, 12);
            Array.Copy(BitConverter.GetBytes((ushort)nextId), 0, group, groupEntry + 12, 2);
            var image = new byte[length];
            Array.Copy(icon, offset, image, 0, length);
            icons.Add(nextId++, image);
        }

        var update = BeginUpdateResource(executable, false);
        if (update == IntPtr.Zero) throw new Win32Exception();
        bool commit = false;
        try {
            foreach (ushort language in languages) {
                foreach (var entry in icons) {
                    if (!UpdateResource(update, Icon, new IntPtr(entry.Key), language, entry.Value, (uint)entry.Value.Length))
                        throw new Win32Exception();
                }
                if (!UpdateResource(update, Group, new IntPtr(groupId), language, group, (uint)group.Length))
                    throw new Win32Exception();
            }
            commit = true;
        } finally {
            if (!EndUpdateResource(update, !commit) && commit) throw new Win32Exception();
        }
    }
}
'@
}

[WizuardIconResources]::Replace((Resolve-Path -LiteralPath $Executable).Path, (Resolve-Path -LiteralPath $Icon).Path)
