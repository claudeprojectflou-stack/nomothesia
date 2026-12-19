#!/usr/bin/env python3
"""Τρέχει όλες τις δοκιμές του φακέλου espa (python3 -I espa/run_tests.py [μέρος-του-ονόματος])."""
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

if __name__ == "__main__":
    pattern = "test_*.py"
    if len(sys.argv) > 1:
        pattern = "test_*%s*.py" % sys.argv[1]
    suite = unittest.TestLoader().discover(HERE, pattern=pattern, top_level_dir=HERE)
    res = unittest.TextTestRunner(verbosity=1).run(suite)
    sys.exit(0 if res.wasSuccessful() else 1)
