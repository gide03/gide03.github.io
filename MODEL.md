# Meter file format

A meter file is JSON that describes every COSEM object of the simulated meter.
Use **Save file** on the page to get a complete example.

```json
{
  "format": "cosem-meter",
  "version": 1,
  "name": "My meter",
  "association": { "client": 32, "password": "12345678" },
  "simulation": { "loads": [18, 11, 24], "powerFactor": 0.92 },
  "objects": [
    { "class": 3, "obis": "1.0.32.7.0.255", "name": "Voltage L1",
      "data": { "type": "uint16", "value": 0 }, "access": "r",
      "scaler": -1, "unit": "V", "source": "voltageL1", "show": true },
    { "class": 1, "obis": "0.0.96.1.0.255", "name": "Serial number",
      "data": { "type": "string", "value": "0000000001" }, "access": "rw" },
    { "class": 70, "obis": "0.0.96.3.10.255", "name": "Relay", "closed": true },
    { "class": 8, "obis": "0.0.1.0.0.255", "name": "Clock" }
  ]
}
```

| Field | Meaning |
|---|---|
| `association` | Client address (1 to 127) and password for the login. It is stored as plain text: do not use a real password. |
| `simulation` | Optional. Load per phase in ampere (0 to 60) and power factor (0.5 to 1). |
| `class` | 1 Data, 3 Register, 8 Clock, 70 Disconnect control |
| `data` | Classes 1 and 3. `type` and `value`, see below. |
| `access` | `r` or `rw` for the value. Default `r`. |
| `scaler`, `unit` | Class 3. Real value = value × 10^scaler. |
| `source` | Class 3, optional. Feeds the value from the simulation: `energy`, `power`, `voltageL1` to `L3`, `currentL1` to `L3`, `frequency`, `powerFactor`. |
| `show` | Class 3, optional. Puts the register on the meter's buttons (first six). |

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

Limits: 200 objects, 900 bytes per encoded value, 1 MB per file.
