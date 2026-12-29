"""Read bounded Unicode Word 97 main stories from the official law archive.

This is intentionally not a general Office converter. MS-CFB v3 sector chains and the MS-DOC
Fib, Clx and PlcPcd structures must agree. Other layouts stay in the manual review queue.
"""
import re
from struct import unpack_from

SIGNATURE = b'\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1'
SECTOR = 512
MINI = 64
CUTOFF = 4096
END = 0xfffffffe
NONE = 0xffffffff
MAX_SECTORS = 109 * (SECTOR // 4)


class UnsupportedDocument(ValueError):
    """Missing, ambiguous, or unsupported legacy document structure."""


def require(condition):
    if not condition:
        raise UnsupportedDocument('旧版 Word 结构不适合自动提取')


def word(buf, at):
    return unpack_from('<H', buf, at)[0]


def number(buf, at):
    return unpack_from('<I', buf, at)[0]


class Compound:
    """Follow only the directory and the two ordinary streams needed to validate the main story."""

    def __init__(self, raw):
        require(SECTOR * 4 <= len(raw) <= SECTOR * (MAX_SECTORS + 1) and raw.startswith(SIGNATURE))
        require(unpack_from('<4H', raw, 26) == (3, 0xfffe, 9, 6))
        require(number(raw, 40) == 0 and number(raw, 56) == CUTOFF and number(raw, 72) == 0)
        self.raw = raw
        self.count = (len(raw) - 1) // SECTOR
        count = number(raw, 44)
        require(1 <= count <= 109 and self.count <= count * 128)
        ids = unpack_from('<' + str(count) + 'I', raw, 76)
        self.used = set(ids)
        require(len(self.used) == count and all(i < self.count for i in ids))
        self.fat = b''.join(self.sector(i) for i in ids)
        require(len(self.fat) == count * SECTOR and all(number(self.fat, i * 4) == 0xfffffffd for i in ids))
        directory = self.chain(number(raw, 48), 64)
        require(len(directory) >= 128 and len(directory) % 128 == 0 and directory[66] == 5)
        self.root = (number(directory, 116), unpack_from('<Q', directory, 120)[0])
        self.entries = {}
        seen = set()
        pending = [number(directory, 76)]
        while pending:
            idx = pending.pop()
            if idx == NONE:
                continue
            require(0 < idx < len(directory) // 128 and idx not in seen)
            seen.add(idx)
            entry = directory[idx*128:(idx+1)*128]
            length = word(entry, 64)
            require(entry[66] == 2 and number(entry, 76) == NONE and 4 <= length <= 64 and length % 2 == 0)
            require(entry[length-2:length] == b'\0\0')
            name = entry[:length-2].decode('utf-16-le')
            require(name in ('WordDocument', '0Table', '1Table', 'Data', 'WpsCustomData',
                             '\x01CompObj', '\x05SummaryInformation', '\x05DocumentSummaryInformation') and name not in self.entries)
            self.entries[name] = (number(entry, 116), unpack_from('<Q', entry, 120)[0])
            pending.extend(unpack_from('<2I', entry, 68))
        require(('0Table' in self.entries) != ('1Table' in self.entries))
        require(self.entries.get('Data', (0, 0))[1] == 0)
        # Only metadata at the top level is allowed. Embedded storages are rejected above.
        require(self.entries.get('\x01CompObj', (0, 0))[1] <= 512)
        require(self.entries.get('WpsCustomData', (0, 0))[1] <= 4096)

    def sector(self, n):
        return self.raw[(n+1)*SECTOR:(n+2)*SECTOR]

    def chain(self, first, limit):
        blocks = []
        n = first
        while n != END:
            require(n < self.count and n not in self.used and len(blocks) < limit)
            self.used.add(n)
            block = self.sector(n)
            blocks.append(block)
            n = number(self.fat, n * 4)
            require(n == END or len(block) == SECTOR)
        require(blocks)
        return b''.join(blocks)

    def regular(self, first, size):
        require(0 < size <= len(self.raw))
        data = self.chain(first, (size + SECTOR - 1) // SECTOR)
        require(len(data) >= size)
        return data[:size]

    def small_table(self, name):
        # The mini FAT and its container are separate *regular* chains. Validate even the
        # metadata chains so a table that aliases other mini sectors cannot supply a CLX.
        first, count = unpack_from('<II', self.raw, 60)
        require(1 <= count <= 8)
        fat = self.regular(first, count * SECTOR)
        container = self.regular(*self.root)
        require(len(container) % MINI == 0 and len(container) // MINI <= len(fat) // 4)
        used, pieces = set(), []
        for key, (n, size) in self.entries.items():
            if not 0 < size < CUTOFF:
                continue
            for _ in range((size + MINI - 1) // MINI):
                require(n < len(container) // MINI and n not in used)
                used.add(n)
                if key == name:
                    pieces.append(container[n*MINI:(n+1)*MINI])
                n = number(fat, n * 4)
            require(n == END)
        return b''.join(pieces)[:self.entries[name][1]]

    def stream(self, name):
        require(name in self.entries)
        first, size = self.entries[name]
        if size < CUTOFF:
            require(name in ('0Table', '1Table') and size >= 21)
            return self.small_table(name)
        return self.regular(first, size)


# Never evaluate field instructions or open a target. Keep only static visible web labels.
# The publisher also inserts these exact empty layout placeholders after some paragraphs.
# Non-empty script labels, local targets, nesting and other instructions stay in review.
EMPTY_PLACEHOLDERS = frozenset({
    'HYPERLINK "javascript:void(0);"',
    'HYPERLINK "https://www.pkulaw.com/chl/javascript:void(0);"',
    'HYPERLINK "javascript:void(0)" \\o "分享到微信"',
})
WEB_LINK = re.compile(r' *HYPERLINK +"https?://[^"\x00-\x20]{1,1024}"(?: +\\[tlo] +"[^"\x00-\x1f]{1,256}")? *')


def visible_text(body, main, table, last):
    offset, length = unpack_from('<II', main, 282)  # FibRgFcLcb97.fcPlcfFldMom
    if not length:
        return body.decode('utf-16-le')
    require(22 <= length <= 256 * 18 + 4 and (length - 4) % 18 == 0 and offset + length <= len(table))
    fields = table[offset:offset+length]
    count = (length - 4) // 6
    require(number(fields, count * 4) == last)
    tags = fields[(count+1)*4:]
    parts, start = [], 0
    for i in range(0, count, 3):
        begin, sep, end = unpack_from('<III', fields, i*4)
        require(start <= begin < sep < end < len(body)//2 and sep - begin < 1500 and 1 <= end - sep <= 513)
        require(tags[i*2:i*2+2] == b'\x13\x58' and tags[i*2+2] & 31 == 20 and tags[i*2+4] & 31 == 21)
        require([word(body, x*2) for x in (begin, sep, end)] == [19, 20, 21])
        instruction = body[(begin+1)*2:sep*2].decode('utf-16-le')
        label = body[(sep+1)*2:end*2].decode('utf-16-le')
        if label:
            require(WEB_LINK.fullmatch(instruction))
            require(label.strip() and all(ord(ch) >= 32 for ch in label))
        else:
            require(instruction.strip() in EMPTY_PLACEHOLDERS)
            require(end+1 < len(body)//2)
        parts.extend((body[start*2:begin*2].decode('utf-16-le'), label))
        start = end + 1
    parts.append(body[start*2:].decode('utf-16-le'))
    return ''.join(parts)


def unicode_story(main, table, last):
    """Follow the logical character ranges, never the gaps between stored fragments."""
    offset, length = unpack_from('<2I', main, 418)
    require(21 <= length <= 9 + 12 * 16 and (length - 9) % 12 == 0 and offset + length <= len(table))
    piece = table[offset:offset+length]
    require(piece[0] == 2 and number(piece, 1) == length - 5)
    size = (length - 9) // 12
    boundaries = unpack_from('<' + str(size + 1) + 'I', piece, 5)
    require(boundaries[0] == 0 and boundaries[-1] == last)
    start, end = unpack_from('<II', main, 24)
    require(max(1536, 156 + word(main, 152) * 8) <= start < end <= len(main))
    stop = start
    fragments = []
    for n in range(size):
        flags, pos, style = unpack_from('<HIH', piece, 9 + 4 * size + 8 * n)
        count = boundaries[n+1] - boundaries[n]
        # Restrict this importer to the simple Unicode layouts present in the archive.
        # Reject linked formatting records, compressed pieces, edits out of order and overlap.
        require(not flags & 0x0007 and style == 0 and count > 0)
        require(pos >= stop and pos % 2 == 0)
        if n == 0 and pos != start:
            # Some templates align the opening text to the next sector after padding.
            require((start, pos) == (1536, 2048) and not any(main[start:pos]))
        stop = pos + 2 * count
        require(stop <= end)
        fragments.append(main[pos:stop])
    require(stop == end)
    return b''.join(fragments)


def paragraphs(raw):
    doc = Compound(raw)
    main = doc.stream('WordDocument')
    flags = word(main, 10)
    require(word(main, 0) == 0xa5ec and word(main, 2) in (0xc1, 0xd9, 0x101, 0x10c, 0x112))
    # Never interpret protected documents, templates or embedded object data.
    require(not flags & 0x8103 and word(main, 32) == 14 and word(main, 62) == 22)
    require(93 <= word(main, 152) <= 183 and number(main, 64) == len(main))
    table = doc.stream('1Table' if flags & 0x0200 else '0Table')
    count, notes, headers, _, comments, endnotes, boxes, header_boxes = unpack_from('<8I', main, 76)
    require(1 < count <= 1_000_000 and not any((notes, comments, endnotes)) and boxes <= 64)
    require(headers + header_boxes <= 4096 and (not header_boxes or headers > 0))
    last = count + headers + boxes + header_boxes + int(headers + boxes + header_boxes > 0)
    story = unicode_story(main, table, last)
    text = visible_text(story[:count*2], main, table, last)
    if boxes:
        # A few footer templates include empty text boxes. Never discard box contents.
        at = 2 * (count + headers)
        require(story[at:at + boxes*2] == b'\r\0' * boxes)
        require('\x08' not in text or re.search(r'\r\x08{1,4}\r+\Z', text))
    # Permit an empty line containing only final layout anchors. Inline objects stay in review.
    text = re.sub(r'\r\x08{1,4}\r+\Z', '\r', text)
    # Preserve manual line and page breaks as boundaries, including adjacent article headings.
    text = text.replace('\x0b', '\r').replace('\x0c', '\r')
    # Never drop unrecognized fields, tables, inline objects or replacement characters.
    require(text.endswith('\r') and not any((ord(c) < 32 and c not in '\r\t')
            or c in '\ufffc\ufffd\u2028\u2029' for c in text))
    return [s.strip() for s in text.split('\r') if s.strip()]
