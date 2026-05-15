let host =
{
    name: "Home Assistant",
    ip: "192.168.178.62",
    port: 8123
};

function log(msg) {
    print(msg);
}

log("Checking host");

Shelly.call(
    "HTTP.GET",
    {
        url: "http://" +
            host.ip +
            ":" +
            host.port,
        timeout: 5
    },

    function (result, error_code, error_message) {
        if (
            error_code === 0 &&
            result
        ) {
            log(
                host.name +
                " OK"
            );
        } else {
            log(
                host.name +
                " FAIL"
            );

            if (error_message) {
                log(error_message);
            }
        }
    }
);