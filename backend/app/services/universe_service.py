import os
import csv
from pathlib import Path
from typing import List, Dict

BASE_DIR = Path(__file__).resolve().parent.parent
INDICES_DIR = BASE_DIR / "data" / "indices"

INDEX_FILE_MAPPING = {
    "NIFTY_50": "ind_nifty50list.csv",
    "NIFTY_100": "ind_nifty100list.csv",
    "NIFTY_200": "ind_nifty200list.csv",
    "NIFTY_500": "ind_nifty500list.csv",
    "NIFTY_MIDCAP_100": "ind_niftymidcap100list.csv",
    "NIFTY_SMALLCAP_100": "ind_niftysmallcap100list.csv",
    "BANK_NIFTY": "ind_niftybanklist.csv",
    "NIFTY_IT": "ind_niftyitlist.csv",
    "NIFTY_AUTO": "ind_niftyautolist.csv",
    "NIFTY_PHARMA": "ind_niftypharmalist.csv",
    "NIFTY_FMCG": "ind_niftyfmcglist.csv",
    "NIFTY_METAL": "ind_niftymetallist.csv",
    "NIFTY_ENERGY": "ind_niftyenergylist.csv",
    "NIFTY_INFRA": "ind_niftyinfralist.csv"
}

OPTION_INDEX_MAPPING: Dict[str, tuple[str, str]] = {
    "NIFTY_50": ("^NSEI", "NIFTY 50"),
    "BANK_NIFTY": ("^NSEBANK", "BANK NIFTY"),
    "FINNIFTY": ("NIFTY_FIN_SERVICE.NS", "FINNIFTY"),
    "MIDCPNIFTY": ("^NSEMDCP50", "MIDCPNIFTY"),
    "SENSEX": ("^BSESN", "SENSEX"),
    "NIFTY_IT": ("^CNXIT", "NIFTY IT"),
    "NIFTY_AUTO": ("^CNXAUTO", "NIFTY AUTO"),
    "NIFTY_PHARMA": ("^CNXPHARMA", "NIFTY PHARMA"),
    "NIFTY_FMCG": ("^CNXFMCG", "NIFTY FMCG"),
    "NIFTY_METAL": ("^CNXMETAL", "NIFTY METAL"),
    "NIFTY_ENERGY": ("^CNXENERGY", "NIFTY ENERGY"),
    "NIFTY_INFRA": ("^CNXINFRA", "NIFTY INFRA"),
}

def get_available_indices() -> List[str]:
    return list(INDEX_FILE_MAPPING.keys())

def resolve_option_indices(indices: List[str] = None) -> Dict[str, str]:
    """
    Returns a dictionary of index ticker -> index display name for Option Trade mode.
    Only resolves indices (never individual stocks).
    """
    symbols: Dict[str, str] = {}
    if indices:
        for idx in indices:
            entry = OPTION_INDEX_MAPPING.get(idx)
            if entry:
                ticker, display_name = entry
                symbols[ticker] = display_name

    if not symbols:
        for ticker, display_name in OPTION_INDEX_MAPPING.values():
            symbols[ticker] = display_name

    return symbols


def get_index_constituents(indices: List[str]) -> List[Dict[str, str]]:
    """
    Returns detailed constituent metadata (symbol, company_name, industry, isin, index)
    for one or more NSE indices from the local CSV files.
    """
    constituents: Dict[str, Dict[str, str]] = {}

    for idx in indices:
        file_name = INDEX_FILE_MAPPING.get(idx)
        if not file_name:
            continue
        file_path = INDICES_DIR / file_name
        if not file_path.exists():
            continue

        with open(file_path, mode="r", encoding="utf-8-sig") as f:
            reader = csv.DictReader(f)
            for row in reader:
                sym = row.get("Symbol")
                if not sym:
                    continue
                sym_clean = sym.strip().upper()
                if sym_clean not in constituents:
                    constituents[sym_clean] = {
                        "symbol": sym_clean,
                        "company_name": (row.get("Company Name") or sym_clean).strip(),
                        "industry": (row.get("Industry") or "Equity").strip(),
                        "series": (row.get("Series") or "EQ").strip(),
                        "isin": (row.get("ISIN Code") or "").strip(),
                        "index": idx,
                    }

    return sorted(constituents.values(), key=lambda x: x["symbol"])

def resolve_symbols_for_indices(indices: List[str], custom_symbols: List[str] = None) -> Dict[str, str]:
    """
    Returns a dictionary of symbol -> company_name
    """
    symbols: Dict[str, str] = {}
    
    for idx in indices:
        file_name = INDEX_FILE_MAPPING.get(idx)
        if not file_name:
            continue
        file_path = INDICES_DIR / file_name
        if not file_path.exists():
            continue

        with open(file_path, mode="r", encoding="utf-8-sig") as f:
            reader = csv.DictReader(f)
            for row in reader:
                sym = row.get("Symbol")
                c_name = row.get("Company Name", sym)
                if sym:
                    sym_clean = sym.strip().upper()
                    symbols[sym_clean] = c_name.strip() if c_name else sym_clean

    if custom_symbols:
        for sym in custom_symbols:
            sym_clean = sym.strip().upper()
            if sym_clean and sym_clean not in symbols:
                symbols[sym_clean] = sym_clean

    return symbols


def get_index_constituents(indices: List[str]) -> List[Dict[str, str]]:
    """
    Returns detailed constituent metadata (symbol, company_name, industry, isin, index)
    for one or more NSE indices from the local CSV files.
    """
    constituents: Dict[str, Dict[str, str]] = {}

    for idx in indices:
        file_name = INDEX_FILE_MAPPING.get(idx)
        if not file_name:
            continue
        file_path = INDICES_DIR / file_name
        if not file_path.exists():
            continue

        with open(file_path, mode="r", encoding="utf-8-sig") as f:
            reader = csv.DictReader(f)
            for row in reader:
                sym = row.get("Symbol")
                if not sym:
                    continue
                sym_clean = sym.strip().upper()
                if sym_clean not in constituents:
                    constituents[sym_clean] = {
                        "symbol": sym_clean,
                        "company_name": (row.get("Company Name") or sym_clean).strip(),
                        "industry": (row.get("Industry") or "Equity").strip(),
                        "series": (row.get("Series") or "EQ").strip(),
                        "isin": (row.get("ISIN Code") or "").strip(),
                        "index": idx,
                    }

    return sorted(constituents.values(), key=lambda x: x["symbol"])

