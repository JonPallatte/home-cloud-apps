/* wifisync: turn "Show this iPhone when on Wi-Fi" on or off, or read it.
 * This is the same lockdown setting Finder/iTunes changes; it lets the device be
 * reached over the network for backups after it has been paired over USB.
 *
 * usage: wifisync UDID on|off|status
 */
#include <stdio.h>
#include <string.h>
#include <libimobiledevice/libimobiledevice.h>
#include <libimobiledevice/lockdown.h>
#include <plist/plist.h>

static const char *DOMAIN = "com.apple.mobile.wireless_lockdown";
static const char *KEY = "EnableWifiConnections";

int main(int argc, char **argv) {
    if (argc < 3 || (strcmp(argv[2], "on") && strcmp(argv[2], "off") && strcmp(argv[2], "status"))) {
        fprintf(stderr, "usage: %s UDID on|off|status\n", argv[0]);
        return 2;
    }
    idevice_t dev = NULL;
    if (idevice_new_with_options(&dev, argv[1], IDEVICE_LOOKUP_USBMUX | IDEVICE_LOOKUP_NETWORK) != IDEVICE_E_SUCCESS) {
        fprintf(stderr, "ERROR: device %s not found\n", argv[1]);
        return 1;
    }
    lockdownd_client_t lc = NULL;
    if (lockdownd_client_new_with_handshake(dev, &lc, "wifisync") != LOCKDOWN_E_SUCCESS) {
        fprintf(stderr, "ERROR: could not talk to the device. Is it paired and unlocked?\n");
        idevice_free(dev);
        return 1;
    }
    int rc = 0;
    if (!strcmp(argv[2], "status")) {
        plist_t val = NULL;
        uint8_t on = 0;
        if (lockdownd_get_value(lc, DOMAIN, KEY, &val) == LOCKDOWN_E_SUCCESS && val &&
            plist_get_node_type(val) == PLIST_BOOLEAN) {
            plist_get_bool_val(val, &on);
        }
        if (val) plist_free(val);
        printf("%s\n", on ? "on" : "off");
    } else {
        int on = !strcmp(argv[2], "on");
        /* lockdownd_set_value takes ownership of the value node */
        lockdownd_error_t err = lockdownd_set_value(lc, DOMAIN, KEY, plist_new_bool(on));
        if (err != LOCKDOWN_E_SUCCESS) {
            fprintf(stderr, "ERROR: the device refused the change (%d)\n", err);
            rc = 1;
        } else {
            printf("%s\n", on ? "on" : "off");
        }
    }
    lockdownd_client_free(lc);
    idevice_free(dev);
    return rc;
}
