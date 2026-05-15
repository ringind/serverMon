let BOT_TOKEN = "BOT_TOKEN";
let CHAT_ID = "123456789";

function telegramTest() {
  let url =
    "https://api.telegram.org/bot" +
    BOT_TOKEN +
    "/sendMessage?chat_id=" +
    CHAT_ID +
    "&text=ShellyTest";
    
  print(url);

  Shelly.call(
    "HTTP.GET",
    { url: url },
    function (result, error_code, error_message) {
      print("error_code:", error_code);
      if (error_message) {
        print("error_message:", error_message);
      }
      if (result) {
        print(JSON.stringify(result));
      }
    }

  );
}

telegramTest();