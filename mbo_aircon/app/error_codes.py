"""Error code database for MBO and other rebadged split aircons.

MBO units are built by different factories, so the same code can mean
different things. Each code set below matches one common factory family.
"auto" decodes against every set and shows all possible meanings.

kind:
  diy      - something you can usually check yourself
  protect  - protection trip, often clears after a reset
  service  - likely needs a technician / part replacement
"""

CODE_SETS = {
    "gree": {
        "label": "Gree-based",
        "note": "Common on many SA rebadged units. E6 = indoor/outdoor communication.",
        "codes": {
            "E1": ("High pressure protection", "protect", "Clean outdoor coil, check outdoor fan runs, make sure nothing blocks airflow."),
            "E2": ("Indoor coil anti-freeze protection", "diy", "Clean filters, check indoor fan speed, let the coil thaw. Low gas if it repeats."),
            "E3": ("Low pressure protection / low refrigerant", "service", "Possible gas leak. Check valves are fully open; a technician must pressure-test."),
            "E4": ("Compressor discharge over-temperature", "service", "Usually low gas or a blocked outdoor coil."),
            "E5": ("Over-current protection", "protect", "Check supply voltage and outdoor coil. Reset at the breaker."),
            "E6": ("Indoor/outdoor communication fault", "diy", "Breaker off 1 minute and back on. Check the interconnect cable (L/N/S or 1/2/3) matches terminal-for-terminal and is tight."),
            "E8": ("High temperature protection (heating) / indoor overload", "protect", "Clean filters, lower setpoint, check indoor fan."),
            "E9": ("Anti-cold-air protection (heating)", "protect", "Normal at heating start-up; it clears on its own."),
            "F1": ("Indoor room temperature sensor fault", "service", "Sensor open/short; check plug on indoor PCB or replace sensor."),
            "F2": ("Indoor coil (evaporator) sensor fault", "service", "Check plug on indoor PCB or replace sensor."),
            "F3": ("Outdoor ambient sensor fault", "service", "Check outdoor PCB sensor plug."),
            "F4": ("Outdoor coil (condenser) sensor fault", "service", "Check outdoor PCB sensor plug."),
            "F5": ("Compressor discharge sensor fault", "service", "Check outdoor PCB sensor plug."),
            "H3": ("Compressor overload protection", "protect", "Check gas charge and outdoor airflow."),
            "H5": ("IPM (inverter module) protection", "service", "Inverter board fault or supply problem."),
            "H6": ("Indoor fan motor no feedback", "diy", "Spin indoor fan by hand with power off; reseat motor plug on indoor PCB."),
            "U8": ("Zero-cross detection fault (indoor)", "service", "Indoor PCB / power supply problem."),
            "C5": ("Jumper cap fault", "service", "Jumper cap on indoor PCB missing or loose."),
            "P8": ("Module high temperature protection", "protect", "Outdoor unit overheating; check airflow around it."),
        },
    },
    "midea": {
        "label": "Midea / TCL / Bosch-based",
        "note": "Midea-family boards. E6 = indoor fan motor fault.",
        "codes": {
            "E0": ("EEPROM / parameter error", "service", "Indoor PCB memory fault; reset, then PCB replacement if it repeats."),
            "E1": ("Indoor/outdoor communication fault", "diy", "Check interconnect cable and outdoor isolator; reset at breaker."),
            "E2": ("Indoor room temperature sensor fault", "service", "Check sensor plug on indoor PCB or replace sensor."),
            "E3": ("Indoor coil temperature sensor fault", "service", "Check sensor plug on indoor PCB or replace sensor."),
            "E4": ("Indoor coil outlet sensor fault / low refrigerant", "service", "Sensor fault or low gas depending on model."),
            "E5": ("Outdoor unit fault / outdoor sensor", "service", "Check outdoor unit display or LEDs for the sub-code."),
            "E6": ("Indoor fan motor fault", "diy", "Power off, spin the indoor barrel fan by hand, check for debris, reseat fan motor plug on indoor PCB. Otherwise fan motor or PCB replacement."),
            "E7": ("EEPROM error", "service", "PCB memory fault."),
            "EB": ("Indoor EEV coil error", "service", "Expansion valve coil fault."),
            "ED": ("Outdoor unit error", "service", "Read the outdoor PCB code."),
            "EE": ("Water level / drain error", "diy", "Clear the drain line and check the condensate pump / float switch."),
            "FE": ("Indoor unit has no address", "service", "Multi-split / VRF addressing issue."),
            "P1": ("High/low voltage protection", "protect", "Check supply voltage (inverter output if on solar)."),
            "P2": ("Compressor top over-temperature", "protect", "Low gas or poor outdoor airflow."),
            "P4": ("Compressor current protection", "protect", "Check voltage, outdoor coil and gas charge."),
        },
    },
    "sa_generic": {
        "label": "SA generic (UST-style)",
        "note": "Used by several SA-imported brands. E6 = coil freeze / overheat protection.",
        "codes": {
            "E0": ("Voltage too high / too low", "protect", "Check supply voltage; on solar, check inverter output and load."),
            "E1": ("Indoor room temperature sensor fault", "service", "Check sensor plug or replace sensor."),
            "E2": ("Indoor coil temperature sensor fault", "service", "Check sensor plug or replace sensor."),
            "E3": ("Outdoor coil temperature sensor fault", "service", "Check outdoor sensor plug."),
            "E5": ("Outdoor coil over-temperature", "protect", "Clean outdoor coil, check outdoor fan, clear obstructions."),
            "E6": ("Evaporator freeze (cooling) / overheat (heating) protection", "diy", "Clean the filters, check indoor fan, let any ice melt, then restart. If it keeps coming back, gas may be low."),
            "E7": ("Indoor fan motor error", "diy", "Spin the indoor fan by hand, reseat the motor plug."),
            "E8": ("Inverter module signal error", "service", "Comms between outdoor PCB and inverter module."),
            "E9": ("Inverter module error", "service", "Outdoor inverter module fault."),
            "EB": ("Compressor discharge sensor fault / discharge over-temperature", "service", "Sensor fault, or low gas causing high discharge temperature."),
        },
    },
    "common": {
        "label": "Common cross-brand",
        "note": "Broad meanings that apply to many brands.",
        "codes": {
            "E1": ("Temperature sensor fault (often indoor)", "service", "Check sensor plugs."),
            "E2": ("Temperature sensor fault (often outdoor/coil)", "service", "Check sensor plugs."),
            "E3": ("Temperature sensor fault", "service", "Check sensor plugs."),
            "E4": ("Low refrigerant / cooling system abnormal", "service", "Gas pressure check by a technician."),
            "F1": ("Communication / wiring fault between units", "diy", "Check the interconnect cable and reset at the breaker."),
            "F2": ("Communication / wiring fault", "diy", "Check the interconnect cable."),
            "F3": ("Communication / wiring fault", "diy", "Check the interconnect cable."),
            "P1": ("Compressor overload / high pressure", "protect", "Turn off, let it cool, check outdoor airflow."),
            "P2": ("Over-current protection", "protect", "Check supply voltage."),
            "P4": ("Discharge pipe over-temperature", "protect", "Low gas or blocked outdoor coil."),
            "FT": ("Condensate water high level", "diy", "Empty the drain pan / clear the drain line."),
        },
    },
}

CODE_SET_IDS = list(CODE_SETS.keys())

NO_ERROR_VALUES = {
    "", "0", "00", "000", "NONE", "OK", "NORMAL", "NO_ERROR", "NOERROR",
    "NO ERROR", "FALSE", "OFF", "UNKNOWN", "UNAVAILABLE", "NULL", "N/A", "-",
}


def normalise(raw):
    """Return a clean code string, 'FAULT' for a bare fault flag, or None."""
    if raw is None:
        return None
    s = str(raw).strip().upper()
    if s in NO_ERROR_VALUES:
        return None
    if s in ("ON", "TRUE", "PROBLEM"):
        return "FAULT"
    s = s.replace(" ", "").replace("-", "").replace(".", "")
    return s or None


def decode(code, code_set="auto"):
    """Decode a normalised code. Returns a dict with all matching meanings."""
    if not code:
        return None
    sets = CODE_SET_IDS if code_set in (None, "", "auto") else [code_set]
    lookup = code
    assumed = False
    if code.isdigit():
        lookup = "E" + str(int(code))
        assumed = True
    matches = []
    for sid in sets:
        entry = CODE_SETS.get(sid, {}).get("codes", {}).get(lookup)
        if entry:
            meaning, kind, check = entry
            matches.append({
                "set": sid,
                "set_label": CODE_SETS[sid]["label"],
                "meaning": meaning,
                "kind": kind,
                "check": check,
            })
    return {
        "code": lookup,
        "raw": code,
        "assumed_prefix": assumed,
        "matches": matches,
    }


def as_table():
    rows = []
    for sid, data in CODE_SETS.items():
        for code, (meaning, kind, check) in data["codes"].items():
            rows.append({
                "set": sid, "set_label": data["label"], "code": code,
                "meaning": meaning, "kind": kind, "check": check,
            })
    return {
        "sets": {k: {"label": v["label"], "note": v["note"]} for k, v in CODE_SETS.items()},
        "rows": rows,
    }
