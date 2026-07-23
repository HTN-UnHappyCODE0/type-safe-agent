# **Báo Cáo Phân Tích Kiến Trúc Kỹ Thuật: Phát Triển Giao Thức Type-Safe Agent RPC (.NET \- TypeScript)**

## **Mở Đầu: Tái Định Nghĩa Giao Tiếp Giữa Frontend Và AI Agent**

Sự trỗi dậy của các Tác tử Trí tuệ Nhân tạo (AI Agents) đang thay đổi triệt để kiến trúc của các ứng dụng web hiện đại. Không giống như các mô hình ngôn ngữ lớn (LLMs) truyền thống hoạt động theo cơ chế "Hỏi \- Đáp" (Request \- Response) tuyến tính, một AI Agent thực thụ sở hữu một "vòng đời suy nghĩ" (reasoning lifecycle) đa luồng và phức tạp. Quá trình này bao gồm việc tiếp nhận ngữ cảnh, phân tích chuỗi logic độc lập, đưa ra các quyết định gọi công cụ bên ngoài (Tool Call), nhận và đánh giá kết quả thực thi (Observation), xử lý lỗi, và cuối cùng mới kết xuất văn bản phản hồi tới người dùng.  
Trong bối cảnh các hệ thống cấp doanh nghiệp thường sử dụng C\# (.NET) làm nền tảng Backend vững chắc để xử lý logic nghiệp vụ và TypeScript (Next.js/React) làm Frontend, việc đồng bộ hóa vòng đời suy nghĩ này tạo ra một rào cản kỹ thuật khổng lồ. Cách tiếp cận truyền thống là đẩy toàn bộ luồng sự kiện (event stream) qua WebSockets hoặc Server-Sent Events (SSE). Tuy nhiên, phương pháp này ép buộc các kỹ sư Frontend phải tự định nghĩa và bóc tách các gói dữ liệu JSON vô định hình một cách thủ công. Sự thiếu đồng bộ về hệ thống kiểu (type system) giữa hai môi trường dẫn đến rủi ro sụp đổ hệ thống (runtime errors) ngay khi Backend thay đổi cấu trúc dữ liệu hoặc đổi tên biến.  
Báo cáo này trình bày một thiết kế kiến trúc toàn diện cho "Type-Safe Agent RPC" – một giao thức chuyên biệt đóng vai trò như một thông dịch viên định kiểu chặt chẽ từ đầu đến cuối (End-to-End Type Safety). Bằng cách khai thác tối đa hệ sinh thái .NET AI (đặc biệt là Microsoft.Extensions.AI), kết hợp với nền tảng truyền tải SignalR và công nghệ tự động sinh mã (Source Generators), kiến trúc này cho phép Frontend "nhìn thấu" và tương tác thời gian thực với các suy luận đa luồng của AI Agent một cách liền mạch, an toàn và tối ưu chi phí.

## **1\. Phân Tích Nút Thắt Kỹ Thuật Hiện Tại (The Pain Point)**

Để hiểu rõ sự cần thiết của một giao thức chuyên biệt, cần phân tích chi tiết quy trình xử lý của một AI Agent thông qua một kịch bản thực tế. Giả sử người dùng đưa ra yêu cầu: "Xóa tài khoản của user X".  
Một AI Agent không thể trực tiếp thực thi lệnh này bằng một chuỗi văn bản. Thay vào đó, mô hình sẽ kích hoạt một chuỗi các bước nội tại:

> 1. **Nhận prompt:** Phân tích ý định của người dùng.  
> 2. **Suy nghĩ (Reasoning):** Tác tử xác định rằng nó cần tìm mã định danh (ID) của "user X" trước, sau đó mới có thể gọi hàm xóa.  
> 3. **Gọi công cụ (Tool Call 1):** Yêu cầu Backend thực thi hàm C\# FindUser(name="X").  
> 4. **Nhận kết quả (Observation):** Backend trả về kết quả định dạng JSON báo cáo ID là 123\.  
> 5. **Gọi công cụ (Tool Call 2):** Yêu cầu Backend thực thi hàm C\# DeleteUser(id=123).  
> 6. **Nhận kết quả (Observation):** Xác nhận xóa thành công.  
> 7. **Trả kết quả cuối:** Sinh văn bản "Đã xóa tài khoản thành công" và đẩy về Frontend.

Trong kiến trúc WebSockets/SSE thông thường, Backend phải tự đóng gói toàn bộ các trạng thái này thành các chuỗi JSON thô và đẩy xuống Frontend. Trọng tải (payload) truyền tải sẽ có dạng vô định hình như {"type": "tool\_call", "name": "FindUser", "args": {"name": "X"}}. Lập trình viên Frontend (TypeScript) bị buộc phải viết hàng loạt khối logic if/else hoặc lệnh switch để kiểm tra thuộc tính type, sau đó ép kiểu thủ công (type casting) cho thuộc tính args dựa trên phán đoán hoặc tài liệu API tĩnh.  
Cách làm này tồn tại ba rủi ro chí mạng. Thứ nhất, nó phá vỡ hoàn toàn nguyên tắc an toàn kiểu (type safety). Nếu kỹ sư Backend đổi tên tham số name thành username trong hàm C\#, trình biên dịch TypeScript không hề hay biết, dẫn đến lỗi "undefined" khi chạy thực tế (runtime exception). Thứ hai, luồng dữ liệu (stream) chứa các trạng thái hỗn hợp giữa văn bản đang được sinh ra (text chunks) và các tín hiệu hệ thống (system signals) làm cho logic xử lý giao diện (UI state management) trên React trở nên phức tạp và dễ phát sinh lỗi bộ nhớ. Thứ ba, việc cố gắng ánh xạ các cấu trúc này thủ công làm chậm tốc độ phát triển và tăng chi phí bảo trì.  
Kiến trúc Type-Safe Agent RPC giải quyết triệt để nút thắt này bằng cách biến lớp giao tiếp mạng trở nên "trong suốt", ép buộc sự đồng nhất về kiểu dữ liệu từ quá trình biên dịch (compile time).

## **2\. Chuẩn Hóa Nguồn Chân Lý Bằng Hệ Sinh Thái .NET AI**

Một sai lầm phổ biến khi xây dựng các framework RPC cho AI là cố gắng định nghĩa lại các khái niệm cơ bản như "Agent", "Tool", hay "Memory" từ đầu. Thay vì đi vào vết xe đổ đó, kiến trúc Type-Safe Agent RPC được thiết kế để trở thành một "lớp vận chuyển" (transport layer) đơn thuần, trong khi toàn bộ logic nghiệp vụ, cấu trúc tác tử và tiêu chuẩn tương tác được ủy thác hoàn toàn cho hệ sinh thái .NET AI của Microsoft, cụ thể là thư viện Microsoft.Extensions.AI (MEAI) và Semantic Kernel.

### **2.1 Tích Hợp Sâu Với Microsoft.Extensions.AI (MEAI) và IChatClient**

Thư viện Microsoft.Extensions.AI cung cấp một lớp trừu tượng đồng nhất thông qua giao diện IChatClient1. Lớp trừu tượng này giải quyết một vấn đề lớn: sự phân mảnh của các SDK từ các nhà cung cấp AI. Bằng cách dựa trên IChatClient, hệ thống có thể hoán đổi linh hoạt giữa Azure OpenAI, Anthropic, Google Gemini hoặc các mô hình mã nguồn mở chạy cục bộ như Ollama mà không làm thay đổi bất kỳ dòng mã nào trong lớp RPC3.  
Khi một Backend C\# nhận truy vấn, phương thức GetStreamingResponseAsync của IChatClient sẽ trả về một luồng các đối tượng ChatResponseUpdate5. Đây là một luồng dữ liệu bất đồng bộ chứa các thành phần đa dạng, bao gồm văn bản thuần túy (TextContent), yêu cầu gọi hàm (FunctionCallContent), và các dữ liệu sử dụng (UsageContent)7. Nhiệm vụ của Type-Safe Agent RPC là đánh chặn (intercept) các đối tượng chuẩn hóa này từ MEAI, tuần tự hóa chúng (serialize), và đẩy qua kênh truyền tải một cách toàn vẹn.

| Yếu Tố Kỹ Thuật | Phương Pháp Truyền Thống | Phương Pháp Tích Hợp MEAI |
| :---- | :---- | :---- |
| **Phụ Thuộc SDK** | Bị khóa cứng vào SDK của một nhà cung cấp (vd: OpenAI SDK). | Trừu tượng hóa hoàn toàn qua IChatClient, linh hoạt thay thế mô hình3. |
| **Kiểu Trả Về** | Chuỗi JSON vô định hình hoặc text thô. | Luồng IAsyncEnumerable\<ChatResponseUpdate\> với các lớp nội dung rõ ràng5. |
| **Đánh Chặn Dữ Liệu** | Phải viết các bộ phân tích cú pháp (parser) can thiệp vào HTTP response. | Tận dụng Middleware pattern và DelegatingChatClient của .NET9. |

### **2.2 Tự Động Hóa Định Nghĩa Công Cụ Với AIFunctionFactory**

Trong quá khứ, các lập trình viên phải tự định nghĩa các thuộc tính (custom attributes) để đánh dấu một hàm C\# là một công cụ, sau đó dùng Reflection để quét và tạo ra lược đồ JSON cung cấp cho LLM. Quá trình này không chỉ chậm chạp mà còn dễ tạo ra các lược đồ JSON không tương thích với đặc tả khắt khe của OpenAI hoặc Gemini11.  
Kiến trúc này tận dụng AIFunctionFactory tích hợp sẵn trong MEAI12. Công cụ này tự động chuyển đổi bất kỳ phương thức (Delegate) C\# nào thành một đối tượng AIFunction. Sức mạnh của AIFunctionFactory nằm ở chỗ nó tự động nội suy lược đồ JSON mô tả các tham số đầu vào và kiểu trả về, phơi bày thông qua thuộc tính AIFunctionDeclaration.JsonSchema14. Lược đồ này được Microsoft tối ưu hóa để đảm bảo độ chính xác tuyệt đối khi truyền cho LLM15. Nhờ đó, Backend C\# thực sự trở thành "Nguồn chân lý" (Source of Truth). Kỹ sư C\# chỉ cần viết logic nghiệp vụ thông thường, hệ thống sẽ tự động biến nó thành các kỹ năng của Tác tử mà không cần bất kỳ lớp bọc (wrapper) thủ công nào.

### **2.3 Quản Lý Chu Kỳ Thử Lại (Retry) và Sửa Lỗi Tự Động**

Một thực tế khi vận hành AI Agent là mô hình ngôn ngữ thường xuyên cung cấp đầu vào không hợp lệ khi gọi công cụ (ví dụ: truyền một chuỗi thay vì một số nguyên, hoặc JSON bị hỏng). MEAI xử lý vấn đề này thông qua lớp FunctionInvokingChatClient7.  
Lớp này đóng vai trò như một Middleware tự động thực thi các hàm C\# khi LLM yêu cầu. Bằng cách kích hoạt thuộc tính IncludeDetailedErrors \= true, hệ thống cho phép ghi nhận các ngoại lệ (exceptions) từ quá trình ép kiểu hoặc thực thi hàm, và tự động đẩy thông báo lỗi chi tiết ngược trở lại lịch sử hội thoại16. Mô hình AI, khi nhận được thông báo lỗi này, có khả năng tự đánh giá và sửa lỗi (self-correct) trong lượt gọi tiếp theo17. Đặc biệt, mọi xung nhịp thử lại này đều được Type-Safe Agent RPC truyền tải về Frontend theo thời gian thực, giúp giao diện người dùng hiển thị trực quan trạng thái "Tác tử đang gặp lỗi và đang tự tìm cách khắc phục", thay vì để người dùng chờ đợi trong mù mờ.

## **3\. Lựa Chọn Nền Tảng Truyền Tải: Tối Ưu Hóa Bằng SignalR**

Sau khi Backend đã được chuẩn hóa với hệ sinh thái .NET, bài toán tiếp theo là làm sao truyền tải luồng sự kiện (event stream) phức tạp này đến Frontend một cách ổn định nhất. Thay vì tự xây dựng hạ tầng mạng từ các chuẩn WebSocket thô, kiến trúc này chọn SignalR làm nền tảng giao thức (Protocol Foundation).

### **3.1 Cơ Chế Tự Động Hạ Cấp (Fallback) và Kháng Lỗi**

Môi trường mạng thực tế chứa đựng vô số rủi ro: tường lửa của doanh nghiệp (corporate firewalls), các proxy server cấu hình sai, hoặc bộ cân bằng tải (load balancers) chặn kết nối WebSockets tĩnh. Nếu tự triển khai WebSockets, các kỹ sư phải mất hàng tháng để xây dựng cơ chế phát hiện lỗi mạng và thực hiện kết nối lại.  
SignalR giải quyết trọn vẹn bài toán này thông qua cơ chế tự động đàm phán giao thức (Protocol Negotiation). Ban đầu, SignalR sẽ ưu tiên thiết lập kết nối WebSockets để đảm bảo khả năng truyền tải song công (full-duplex) với độ trễ thấp nhất18. Tuy nhiên, nếu phát hiện môi trường không hỗ trợ, nó sẽ tự động hạ cấp (fallback) xuống Server-Sent Events (SSE), và trong trường hợp xấu nhất là Long Polling18. Việc "bọc" SignalR lại thành một Agent Protocol giúp đảm bảo ứng dụng Frontend luôn nhận được luồng suy nghĩ của AI bất chấp các hạn chế vật lý của môi trường mạng lưới, đồng thời tận dụng cơ chế kết nối lại tự động (Automatic Reconnect) của thư viện @microsoft/signalr18.

### **3.2 Sức Mạnh Của Bidirectional Streaming Với IAsyncEnumerable**

Yêu cầu cốt lõi của một AI Agent là khả năng truyền phát dữ liệu sinh ra liên tục (streaming). Kể từ các phiên bản .NET Core gần đây, SignalR hỗ trợ xuất sắc Native Streaming thông qua các giao diện IAsyncEnumerable\<T\> và ChannelReader\<T\>20.  
Kiến trúc RPC sẽ thiết kế một SignalR Hub đóng vai trò như cầu nối. Khi Frontend gọi một phương thức, Backend C\# không trả về một kết quả tĩnh, mà trả về một IAsyncEnumerable\<AgentEvent\>. Thông qua cơ chế Iterator của C\# 8.0 trở lên, Backend liên tục giám sát tiến trình của IChatClient và sử dụng từ khóa yield return để đẩy từng đối tượng ChatResponseUpdate (hoặc AgentEvent đã được ánh xạ) xuống Frontend5. Dữ liệu được gửi đi ngay lập tức thay vì phải chờ toàn bộ đoạn văn bản được tạo thành, tối ưu hóa thời gian phản hồi đầu tiên (Time To First Byte \- TTFB)20.  
Đồng thời, SignalR cũng hỗ trợ Client-to-Server streaming20. Điều này cho phép Frontend mở một luồng dữ liệu liên tục để truyền tín hiệu âm thanh (nếu phát triển Voice Agent) hoặc các tệp tin lớn trực tiếp lên bộ nhớ của Tác tử mà không làm tắc nghẽn bộ đệm bộ nhớ của hệ thống22.

## **4\. An Toàn Kiểu Dữ Liệu Toàn Diện (End-to-End Type Safety) Bằng Tự Động Sinh Mã**

Trái tim của kiến trúc Type-Safe Agent RPC chính là quá trình dịch thuật kiểu dữ liệu tĩnh từ Backend sang Frontend thông qua công nghệ tự động sinh mã (Code Generation). Khác với các thư viện kết nối thông thường chỉ chuyển đổi dữ liệu qua lại dưới dạng chuỗi, hệ thống này thiết lập một khế ước phần mềm (software contract) khắt khe.

### **4.1 Khai Thác .NET Source Generators**

Thay vì dựa vào các công cụ phân tích Reflection tại thời điểm chạy (runtime) làm giảm hiệu suất, kiến trúc này tận dụng công nghệ .NET Source Generators để phân tích mã tĩnh ngay tại thời điểm biên dịch (compile time)24. Bằng cách học hỏi từ kiến trúc của các thư viện mã nguồn mở như Tapper hay TypedSignalR.Client.TypeScript, hệ thống có thể trích xuất toàn bộ Cây Cú pháp Trừu tượng (Abstract Syntax Tree \- AST) của các lớp C\# và dịch chúng sang các cấu trúc TypeScript tương ứng25.  
Các lập trình viên C\# chỉ cần gắn nhãn (attribute) \[TranspilationSource\] lên các định nghĩa Interface của Hub, hoặc các lớp Data Transfer Objects (DTO) được sử dụng làm tham số cho các Tool25. Ngay lập tức, tiến trình biên dịch sẽ tạo ra các tệp .ts tương ứng.

### **4.2 Ánh Xạ Kiểu Dữ Liệu An Toàn**

Sự chênh lệch về hệ thống kiểu giữa C\# và TypeScript được giải quyết thông qua các bộ quy tắc ánh xạ (mapping rules) chính xác. Cụ thể:

* Các kiểu số nguyên (numeric types) của C\# như int, long, double, decimal đều được quy chuẩn an toàn về kiểu number của TypeScript25.  
* Các kiểu phức hợp như Guid, DateTime được chuyển hóa thành chuỗi string, đi kèm với các kiểu định dạng (type aliases) trong TypeScript để ghi chú rõ ràng mục đích sử dụng27.  
* Đặc biệt, hệ thống Enum của C\# có thể được biên dịch thành các Union Types dạng chuỗi (String Unions) trong TypeScript, giải quyết triệt để vấn đề sai lệch giá trị số nguyên trong tuần tự hóa JSON truyền thống25.

Sự chặt chẽ này tạo ra một vòng lặp phản hồi (feedback loop) cực nhanh cho đội ngũ phát triển. Ví dụ, nếu kỹ sư Backend quyết định đổi tên thuộc tính UserId thành TargetId trong một DTO, tiến trình biên dịch sẽ lập tức cập nhật tệp giao diện TypeScript. Khi đó, lệnh npm run build trên Frontend Next.js sẽ báo lỗi (compile error) chính xác tại dòng mã cố gắng truy cập thuộc tính UserId cũ. Rủi ro lỗi ngầm (silent failures) do sai lệch định dạng JSON bị triệt tiêu hoàn toàn. Ngoài ra, thay vì sử dụng chuẩn JSON tiêu chuẩn đôi khi khá cồng kềnh, kiến trúc có thể cấu hình sử dụng MessagePack – một định dạng nhị phân nhẹ gọn – để tối ưu hóa băng thông mạng cho SignalR25.

## **5\. Cơ Chế Hủy Tác Vụ Hai Chiều (Bidirectional Cancellation)**

Vận hành các hệ thống AI Agents, đặc biệt là khi tương tác với các LLMs thương mại như GPT-4 hay Claude, tốn kém chi phí đáng kể dựa trên lượng token sinh ra. Một kịch bản phổ biến gây lãng phí lớn là người dùng tắt trình duyệt, chuyển trang, hoặc nhấn nút "Dừng tạo" trong khi Agent vẫn đang miệt mài sinh ra hàng ngàn token cho một báo cáo dài. Kiến trúc này tích hợp cơ chế hủy tác vụ hai chiều đồng bộ sâu từ trình duyệt đến nhân máy chủ của LLM.

### **5.1 Bắt Tín Hiệu Hủy Tại Trình Duyệt Với AbortController**

Trong hệ sinh thái JavaScript/TypeScript hiện đại, tiêu chuẩn để kiểm soát và hủy các tác vụ bất đồng bộ (asynchronous operations) là AbortController và AbortSignal29. React Hooks do hệ thống RPC cung cấp sẽ tận dụng trực tiếp tiêu chuẩn này.  
Khi luồng suy nghĩ của Agent bắt đầu, Frontend khởi tạo một AbortController. Tín hiệu signal từ bộ điều khiển này được truyền vào cấu hình của luồng SignalR. Khi người dùng thao tác hủy (hoặc Component bị tháo gỡ khỏi DOM), lệnh abortController.abort() được thực thi29. Lúc này, lớp client của SignalR sẽ bắt tín hiệu và lập tức gọi hàm dispose() trên đối tượng đăng ký (ISubscription) của luồng stream hiện tại20.

### **5.2 Truyền Dẫn Hủy Bỏ Tại Backend Bằng CancellationToken**

Khi kết nối luồng bị đóng từ Frontend, SignalR truyền tải một gói tin ngắt kết nối đặc biệt về Backend. Tại Hub của SignalR, phương thức phát luồng (stream method) được thiết kế với một tham số có nhãn \[EnumeratorCancellation\] CancellationToken20.  
Gói tin ngắt kết nối sẽ lập tức làm thay đổi trạng thái của tham số này, kích hoạt thuộc tính IsCancellationRequested20. Kiến trúc RPC bắt buộc các kỹ sư Backend truyền xuyên suốt (flow) CancellationToken này vào mọi lớp dịch vụ bên dưới, và quan trọng nhất là truyền vào phương thức IChatClient.GetStreamingResponseAsync(...) của thư viện MEAI5.  
Sự liên kết này tạo ra một phản ứng dây chuyền hoàn hảo: Sự kiện click chuột trên trình duyệt TypeScript ngay lập tức khiến HTTP Client của C\# ngắt kết nối TCP với máy chủ của OpenAI, buộc OpenAI ngừng sinh token ngay khoảnh khắc đó. Không một token thừa nào bị tính phí.

| Các Lớp Triển Khai | Công Nghệ Áp Dụng | Cơ Chế Hoạt Động |
| :---- | :---- | :---- |
| **Giao Diện (TypeScript)** | AbortController & AbortSignal | Khởi tạo lệnh abort() khi người dùng tương tác29. |
| **Kênh Truyền Tải (SignalR)** | ISubscription.dispose() | Ngắt kết nối luồng cục bộ, gửi tín hiệu hủy về Hub20. |
| **Xử Lý Backend (C\#)** | \[EnumeratorCancellation\] CancellationToken | Chuyển trạng thái Token sang Canceled20. |
| **Dịch Vụ AI (.NET AI)** | IChatClient.GetStreamingResponseAsync | Đóng kết nối HTTP với nhà cung cấp LLM, ngắt sinh token5. |

*Khuyến cáo kiến trúc:* Khi thao tác với CancellationToken trên SignalR, hệ thống cần được bao bọc bởi các khối try/finally vững chắc để đảm bảo giải phóng bộ nhớ (dispose) của các Channel Writers. Một số báo cáo kỹ thuật đã chỉ ra khả năng rò rỉ bộ nhớ (memory leak) do callback của Token không được dọn dẹp đúng cách nếu luồng bị ép buộc hủy bởi ngoại lệ bất ngờ20.

## **6\. Quản Lý Phiên (Session) Và Bộ Nhớ (Memory) Stateful**

Việc truyền tải qua lại toàn bộ mảng lịch sử tin nhắn (chat history) giữa Client và Server trong mỗi lượt tương tác là một sự lãng phí tài nguyên nghiêm trọng. Khi cuộc trò chuyện với AI Agent kéo dài, chuỗi ngữ cảnh có thể phình to lên tới hàng chục nghìn token (tương đương hàng megabyte dữ liệu). Nếu ép buộc Frontend gửi lại toàn bộ mảng này, hệ thống sẽ gặp hiện tượng độ trễ cao (high latency) và tràn bộ nhớ trên các thiết bị di động yếu.

### **6.1 Kiến Trúc Tối Giản Trọng Tải Client (Lightweight Payload)**

Kiến trúc Type-Safe Agent RPC đảo ngược hoàn toàn mô hình này bằng cách áp dụng phương pháp Stateful Backend. Frontend (Client) bị tước bỏ trách nhiệm quản lý ngữ cảnh quá khứ. Thay vào đó, nó chỉ duy trì một chuỗi định danh duy nhất gọi là threadId (hoặc sessionId).  
Khi người dùng gửi một yêu cầu, payload truyền tải qua SignalR RPC là cực kỳ nhỏ gọn:

JSON  
{  
  "threadId": "session-12345",  
  "message": "Phân tích doanh thu của người dùng này"  
}

Client không hề hay biết về các tin nhắn trước đó, cũng như không lưu trữ các cấu trúc trung gian của các đợt Tool Calls mà Agent đã thực thi.

### **6.2 Phục Hồi Ngữ Cảnh Tự Động Qua Middleware Của IChatClient**

Giao diện IChatClient của hệ sinh thái .NET được thiết kế tinh tế để hỗ trợ cả mô hình dịch vụ không trạng thái (stateless) lẫn có trạng thái (stateful)3. Để Backend tự động khôi phục ngữ cảnh, hệ thống sử dụng Mẫu thiết kế Decorator (Decorator Pattern) để bọc một lớp bộ nhớ xung quanh IChatClient cốt lõi, tương tự như cách hoạt động của DistributedCachingChatClient3.  
Quy trình quản lý phiên (Session Management) diễn ra như sau:

> 1. **Tiếp nhận (Ingestion):** SignalR Hub nhận threadId và câu lệnh mới từ Frontend.  
> 2. **Khôi phục (Hydration):** Lớp Middleware nội suy tự động truy vấn cơ sở dữ liệu (như Redis Cache, CosmosDB, hoặc SQL Server) để tải toàn bộ đối tượng IList\<ChatMessage\> liên quan đến threadId đó3.  
> 3. **Hợp nhất & Thực thi (Merge & Execute):** Câu lệnh mới được đẩy vào danh sách lịch sử. Sau đó, toàn bộ danh sách được truyền vào mô hình AI.  
> 4. **Truyền phát & Lưu trữ (Streaming & Persistence):** Khi AI bắt đầu luồng phản hồi, dữ liệu được truyền phát song song về Frontend theo thời gian thực (giúp giảm TTFB). Đồng thời, sau khi luồng hoàn tất, Middleware âm thầm lưu lại toàn bộ các đối tượng vừa sinh ra (kể cả lịch sử các vòng lặp Tool Calls nội bộ) vào lại Redis/CosmosDB.

Sự tách biệt này đảm bảo Frontend luôn duy trì hiệu năng cao nhất, đồng thời cho phép người dùng chuyển đổi thiết bị (từ máy tính sang điện thoại) mà vẫn duy trì liên tục ngữ cảnh của Agent chỉ bằng cách tải lại cùng một threadId.

## **7\. Bảo Mật Chuyên Sâu: Tích Hợp Xác Thực (AuthN) Và Định Tuyến (RBAC)**

Một AI Agent có quyền truy cập vào các công cụ thực thi mã (như DeleteUser, UpdateDatabase) tiềm ẩn rủi ro bảo mật hệ thống nghiêm trọng hơn rất nhiều so với các API thông thường. Kẻ gian có thể sử dụng các kỹ thuật tấn công như Prompt Injection để lừa Agent thực thi các lệnh nguy hiểm. Do đó, kênh truyền tải RPC phải tích hợp hoàn hảo với hệ thống xác thực và ủy quyền (AuthN/AuthZ) mạnh mẽ của .NET.

### **7.1 Thách Thức Truyền JWT Qua WebSockets**

Trong phát triển REST API truyền thống, JSON Web Token (JWT) được truyền một cách bảo mật qua HTTP Header (Authorization: Bearer \<token\>). Tuy nhiên, tiêu chuẩn API WebSockets của trình duyệt web (và các thư viện bọc như SignalR) lại không cho phép lập trình viên tùy chỉnh các HTTP Headers khi khởi tạo kết nối33.  
Để giải quyết giới hạn vật lý này, JWT bắt buộc phải được mã hóa và gắn vào chuỗi truy vấn (query string) của URL khi tạo kết nối. Trên Frontend Next.js, cấu hình này được xử lý thông qua hàm accessTokenFactory:

TypeScript  
const connection \= new signalR.HubConnectionBuilder()  
    .withUrl("/agent-hub", { accessTokenFactory: () \=\> getJwtToken() })  
    .build();

Quá trình này biến đổi URL đích thành một định dạng tương tự ws://domain/agent-hub?access\_token=\<JWT\>33. Mặc dù JWT bị hiển thị trên URL, quá trình truyền tải vẫn được mã hóa an toàn nếu máy chủ sử dụng giao thức WSS (WebSockets over SSL/TLS).

### **7.2 Đón Nhận Và Xác Thực Tại .NET Middleware**

Về phía Backend, lõi bảo mật của ASP.NET Core phải được tùy chỉnh để đánh chặn các kết nối SignalR, trích xuất token từ chuỗi truy vấn thay vì Header mặc định. Quá trình này được thực hiện thông qua việc gắn logic vào sự kiện OnMessageReceived của cấu hình JwtBearerEvents33. Hệ thống C\# sẽ kiểm tra sự hiện diện của tham số access\_token trong chuỗi truy vấn, và nếu có, tự động gán nó vào thuộc tính context.Token33.  
Nhờ thao tác Middleware này, nhân bảo mật của ASP.NET Core sẽ xử lý JWT này y hệt như các Token thông thường, tự động giải mã, xác minh chữ ký, và thiết lập đối tượng ClaimsPrincipal cho ngữ cảnh kết nối.

### **7.3 Phân Quyền Vai Trò (RBAC) Cho AI Tools**

Sau khi xác thực thành công, đối tượng Context.User trong SignalR Hub chứa toàn bộ các quyền hạn (Claims) của người dùng hiện tại35. Kiến trúc RPC cung cấp một cơ chế bảo mật nhiều lớp:

* **Bảo vệ Cấp độ Hub (Hub-Level Security):** Sử dụng thuộc tính \[Authorize\] trên toàn bộ lớp SignalR Hub, đảm bảo hệ thống lập tức từ chối kết nối và trả về mã lỗi 401 Unauthorized nếu JWT không hợp lệ hoặc hết hạn34.  
* **Bảo vệ Cấp độ Công cụ (Tool-Level RBAC):** Không phải người dùng nào cũng được phép kích hoạt mọi công cụ. Khai thác hệ thống phân quyền của .NET, các lập trình viên có thể gắn các nhãn ủy quyền như \[Authorize(Roles \= "Admin")\] trực tiếp lên các hàm C\# được định nghĩa là công cụ36.

Trong quá trình AI Agent hoạt động, nếu LLM yêu cầu gọi hàm DeleteUser, lớp RPC Framework sẽ can thiệp và kiểm tra đối tượng Context.User trước khi thực sự thực thi hàm C\#. Nếu người dùng không có cờ "Admin", hệ thống sẽ chặn đứng luồng thực thi, từ chối lệnh gọi hàm, và trả về cho LLM một sự kiện cảnh báo hệ thống (System Event): *"Lỗi: Người dùng hiện tại không đủ thẩm quyền thực thi tác vụ này"*. Cơ chế bảo vệ phần cứng này (hardcoded guardrails) đảm bảo an toàn tuyệt đối, vì dù kẻ tấn công có dùng ngôn từ xảo quyệt để "thuyết phục" AI gọi hàm xóa, lệnh đó vẫn bị từ chối bởi nhân bảo mật độc lập của hệ thống.

## **8\. Trải Nghiệm Lập Trình Viên (DX): Agent Playground Và React Hooks**

Một giao thức tốt phải đi kèm với một trải nghiệm phát triển xuất sắc. Kiến trúc Type-Safe Agent RPC không chỉ tối ưu mã máy mà còn tối ưu hóa quy trình làm việc của đội ngũ kỹ sư.

### **8.1 Agent Playground: Môi Trường Kiểm Thử Cục Bộ**

Trong thế giới REST API, Swagger/OpenAPI là công cụ không thể thay thế giúp các kỹ sư Backend kiểm thử và tài liệu hóa các endpoint mà không cần Frontend. Lấy cảm hứng từ các thư viện mã nguồn mở như TypedSignalR.Client.DevTools, kiến trúc này tích hợp sẵn một giao diện người dùng có tên gọi là **Agent Playground**27.  
Chỉ với một dòng mã cấu hình app.UseAgentDevelopmentUI() trong chu trình HTTP tĩnh của C\#, Backend sẽ tự động phơi bày một giao diện web mô phỏng27. Agent Playground phân tích các định nghĩa Hub và Tool tĩnh, tự động tạo ra một bảng điều khiển tương tác. Các kỹ sư Backend có thể:

> 1. Truy cập vào giao diện web, nhập JWT Token mô phỏng để vượt qua xác thực27.  
> 2. Nhập câu truy vấn (Prompt) vào hộp văn bản tự động sinh.  
> 3. Nhấn nút thực thi và theo dõi luồng tín hiệu SignalR hiển thị trên thời gian thực (được định dạng JSON gọn gàng)27.

Chức năng này cực kỳ đáng giá bởi nó phơi bày toàn bộ "vòng đời suy nghĩ" của Agent một cách trực quan: Từ lúc nhận prompt, xuất hiện tín hiệu Tool Call, nhận kết quả, đến lúc xuất ra văn bản. Backend Developer có thể phát triển, gỡ lỗi và hoàn thiện AI Agent độc lập, giải phóng hoàn toàn sự phụ thuộc chờ đợi đội ngũ Frontend tích hợp giao diện.

### **8.2 React Hooks Định Kiểu Chặt Chẽ Cho Next.js**

Để thu hẹp khoảng cách giữa sự phức tạp của luồng sự kiện SignalR và trải nghiệm mượt mà của lập trình viên Frontend, kiến trúc sẽ cung cấp một gói thư viện NPM độc lập (ví dụ: @myrepo/dotnet-agent-react). Gói thư viện này chứa đựng các React Hooks mạnh mẽ, được thiết kế tinh xảo tương tự như triết lý của Vercel AI SDK39 nhưng mang thêm sức mạnh của Type Safety tự động sinh.  
Trọng tâm của gói này là Hook useAgentStream. Hook này trừu tượng hóa toàn bộ sự phức tạp của cơ sở hạ tầng mạng:

* **Quản Lý Vòng Đời Kết Nối (Connection Lifecycle):** Tự động xử lý các trạng thái từ Connecting, Connected, Disconnected, đến Reconnecting (nhờ cơ chế tự động thử lại của SignalR)41.  
* **Trạng Thái Đồng Bộ Bối Cảnh (Context Sync):** Hook duy trì một mảng trạng thái (State) chứa các sự kiện nhận được từ luồng IAsyncEnumerable. Mỗi mảnh dữ liệu truyền đến đều được tự động hợp nhất (merge) để tái cấu trúc câu trả lời của AI trên UI43. Lập trình viên React chỉ cần thực hiện vòng lặp (map) trên mảng này để kết xuất giao diện.  
* **Giao Diện Điều Khiển Mượt Mà:** Hook cung cấp sẵn các phương thức như sendMessage(), và đặc biệt là stop() – một vỏ bọc (wrapper) gọi trực tiếp đến AbortController.abort() đã đề cập ở Phần 5, kích hoạt hủy luồng hai chiều ngay lập tức29.

Việc đóng gói toàn bộ quy trình giải nén MessagePack, quản lý WebSockets và xử lý bất đồng bộ vào một Hook TypeScript giúp các kỹ sư giao diện tập trung 100% vào việc thiết kế UI. Tận dụng tối đa công cụ hỗ trợ gợi ý mã (IntelliSense) của các IDE, lập trình viên sẽ luôn biết chính xác cấu trúc dữ liệu trả về từ Agent là gì, hoàn thành bức tranh về một quy trình phát triển an toàn, nhanh chóng và không có điểm mù (blind spots).

## **Kết Luận**

Kiến trúc "Type-Safe Agent RPC" đại diện cho một bước tiến cần thiết để đưa các ứng dụng AI Agent vào môi trường sản xuất thực tế. Bằng việc định vị lại hệ sinh thái .NET AI (Microsoft.Extensions.AI) làm lõi thông minh và SignalR làm lõi truyền tải động lực, hệ thống khắc phục hoàn toàn điểm yếu của các luồng WebSockets/SSE truyền thống.  
Sự kết hợp giữa công nghệ Source Generators tự động sinh mã nhằm đảm bảo an toàn kiểu dữ liệu (End-to-End Type Safety), cơ chế truyền tải trạng thái thông minh để giảm tải cho Client, tính năng hủy luồng hai chiều giúp tiết kiệm chi phí vận hành, và bảo mật RBAC nhiều lớp đã tạo ra một giao thức chuyên biệt mạnh mẽ. Cùng với bộ công cụ trải nghiệm nhà phát triển xuất sắc như Agent Playground và React Hooks, giải pháp này không chỉ tối ưu hóa hiệu năng và độ an toàn của hệ thống mà còn giải phóng tiềm năng sáng tạo của đội ngũ kỹ sư phần mềm trong kỷ nguyên trí tuệ nhân tạo.