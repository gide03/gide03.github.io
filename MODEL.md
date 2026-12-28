# Meter file format

A meter file is JSON that describes every COSEM object of the simulated meter.
Use **Save file** on the page to get a complete example.

```json
{
  "format": "cosem-meter",
  "version": 2,
  "name": "My meter",
  "associations": [
    { "name": "Public", "client": 16, "auth": "none" },
    { "name": "Operator", "client": 48, "auth": "low", "password": "87654321" }
  ],
  "simulation": { "loads": [18, 11, 24], "powerFactor": 0.92 },
  "objects": [
    { "class": 3, "obis": "1.0.32.7.0.255", "name": "Voltage L1",
      "data": { "type": "uint16", "value": 0 }, "access": { "48": "r" },
      "scaler": -1, "unit": "V", "source": "voltageL1", "show": true },
    { "class": 1, "obis": "0.0.96.1.0.255", "name": "Serial number",
      "data": { "type": "string", "value": "0000000001" }, "access": { "16": "r", "48": "rw" } },
    { "class": 70, "obis": "0.0.96.3.10.255", "name": "Relay", "closed": true,
      "access": { "48": "rx" } },
    { "class": 8, "obis": "0.0.1.0.0.255", "name": "Clock",
      "access": { "16": "r", "48": "r" } }
  ]
}
```

| Field | Meaning |
|---|---|
| `associations` | 1 to 8 logins. `client` is the client address (1 to 127), `auth` is `none` or `low` (password). Passwords are stored as plain text: do not use a real one. |
| `simulation` | Optional. Load per phase in ampere (0 to 60) and power factor (0.5 to 1). |
| `class` | 1 Data, 3 Register, 8 Clock, 70 Disconnect control |
| `data` | Classes 1 and 3. `type` and `value`, see below. |
| `access` | Rights per client address, see below. An object is listed only for clients that have a right on it. |
| `timeZone` | Class 8, optional. Minutes, -840 to 840. |
| `scaler`, `unit` | Class 3. Real value = value × 10^scaler. |
| `source` | Class 3, optional. Feeds the value from the simulation: `energy`, `power`, `voltageL1` to `L3`, `currentL1` to `L3`, `frequency`, `powerFactor`. |
| `show` | Class 3, optional. Puts the register on the meter's buttons (first six). |

**Access rights** are set per association, attribute and method:

```json
"access": {
  "16": { "attributes": { "1": "r", "2": "r" } },
  "32": "r",
  "48": { "attributes": { "1": "r", "2": "rw", "3": "r" } }
}
```

- `attributes`: `r`, `w` or `rw` per attribute number. Leave an attribute out for no access.
- `methods`: list of method numbers that may be executed, such as `[1, 2]`. Only class 70 has methods.
- Shorthand: a string of letters. `r` reads every attribute, `w` writes attribute 2, `x` executes every method.
- Attributes that can be written: 2 of class 1, 2 and 3 of class 3, 2 and 3 of class 8. Attribute 2 of a register with a `source` cannot.

**Units:** `s`, `°C`, `m³`, `W`, `VA`, `var`, `Wh`, `VAh`, `varh`, `A`, `V`, `Hz`, `%`, or empty.

**Data types:** `int8` to `int64`, `uint8` to `uint64`, `enum`, `boolean`, `float32`, `float64`,
`string` (ASCII), `octet-string` (hex, such as `"0A FF"`), `array` and `structure`.
Write 64-bit numbers beyond 2^53 as strings. An `array` or `structure` holds a list of data:

```json
{ "type": "structure", "value": [
  { "type": "uint16", "value": 100 },
  { "type": "string", "value": "Demo site" }
] }
```

Association *n* appears in the meter as object `0.0.40.0.n.255` (class 15), and as `0.0.40.0.0.255` for the client that uses it.
Files in the older version 1 format, with a single `association`, can still be opened.

A live value that does not fit in its data type is held at the largest value of that type, so choose the scaler and type together.

Limits: 200 objects, 900 bytes per encoded value, 1 MB per file.
