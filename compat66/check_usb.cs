// Offline-only entry point. No production startup, adb, listeners, USB or network calls.
var passed = new List<string>();
void Expect(bool ok, string what){
    if (!ok) throw new InvalidOperationException(what);
    passed.Add(what);
}
try {
    const string pkg="net.oxog.phonebox.panelwv66", ns="net.oxog.phonebox.deskpanel";
    string dump=$"  [{pkg}.usb]:\r\n    Provider{{fe204 {pkg}/{ns}.UsbKeyProvider}}\r\n";
    Expect(UsbLink.OwnsKeyProvider(dump),"independent package + original provider class");
    Expect(!UsbLink.OwnsKeyProvider(dump.Replace(pkg,ns)),"reject stock package");
    Expect(!UsbLink.OwnsKeyProvider(dump.Replace(pkg+"/",ns+"/")),"reject different owner");
    Expect(!UsbLink.OwnsKeyProvider(dump.Replace(ns+".UsbKeyProvider",".UsbKeyProvider")),"reject wrong class");
    Expect(AdbReverse.PanelActivity==pkg+"/"+ns+".MainActivity","explicit component");
    Expect(AdbReverse.HasAnyRule("UsbFfs tcp:8765 tcp:45000\n"),"detect pre-existing reverse");
    var fakeKey=new string('z',43);
    var manifest=File.ReadAllText("results/manifest.txt");
    Expect(manifest.Contains("package=\""+UsbLink.Package+"\"") &&
        manifest.Contains("\""+UsbLink.Package+".usb\"") &&
        manifest.Contains("\""+ns+".UsbKeyProvider\"") &&
        manifest.Contains("\""+ns+".MainActivity\""),"APK manifest matches Agent component and provider");
    var allCalls=new Dictionary<string,List<string>>();
    const string fakeConfig="build/csharp/fixture-config.json";
    File.WriteAllText(fakeConfig,"{}");
    foreach(var test in new[]{"success","stockOnly","badOwner","busyPort","invalidKey","unauthorized"}){
        string fp=new string('a',64);
        var link=new UsbLink(47123,fp);
        var manager=new AdbReverse(new ConfigStore(fakeConfig),
            Microsoft.Extensions.Logging.Abstractions.NullLogger<AdbReverse>.Instance, usb:link)
            { Finder=_=>"NO_ADB_OFFLINE_ONLY" };
        var calls=allCalls[test]=new();
        AdbReverse.Respond=psi=>{
            if(psi.FileName!="NO_ADB_OFFLINE_ONLY")throw new Exception("unexpected executable");
            var cmd=string.Join(" ",psi.ArgumentList);
            calls.Add(cmd);
            if(cmd=="devices")return "List of devices attached\nfixture\t"+(test=="unauthorized"?"unauthorized":"device")+"\n";
            if(!cmd.StartsWith("-s fixture "))throw new Exception(cmd);
            cmd=cmd.Substring("-s fixture ".Length);
            if(cmd=="shell getprop ro.build.version.sdk")return "28\n";
            if(cmd=="reverse --list")return test=="busyPort"?"UsbFfs tcp:8765 tcp:47124\n":"";
            if(cmd=="shell pm path "+pkg)return test=="stockOnly"?"":"package:/fixture/base.apk";
            if(cmd=="shell dumpsys package "+pkg)return test=="badOwner"?dump.Replace(pkg+"/",ns+"/"):dump;
            if(cmd=="shell content query --uri content://"+pkg+".usb/key")return "Row: 0 key="+(test=="invalidKey"?"bad":fakeKey);
            if(cmd=="shell content insert --uri content://"+pkg+".usb/pin --bind fp:s:"+fp && test=="success")return "";
            if(cmd=="reverse tcp:8765 tcp:47123" && test=="success")return "";
            throw new InvalidOperationException(test+" "+cmd);
        };
        await manager.TestRound();
        var wrote=calls.Any(s=>s.Contains("content insert")||s.Contains("reverse tcp:"));
        Expect(test=="success" ? link.HasKey("fixture") && calls.Count==8 &&
            calls[5].Contains("content query") && calls[6].Contains("content insert") && calls[7].EndsWith("reverse tcp:8765 tcp:47123")
            : !link.HasKey("fixture")&&!wrote,"simulated adb round: "+test);
        if(test=="badOwner")Expect(!calls.Any(s=>s.Contains("content query")),"reject wrong owner before key read");
    }
    File.WriteAllText("results/adb-simulation.json",JsonSerializer.Serialize(allCalls,new JsonSerializerOptions{WriteIndented=true}));
    Expect(UsbLink.ParseKey("Row: 0 key="+fakeKey)==fakeKey && UsbLink.ParseKey("Row: 0 key=bad")==null,"synthetic provider response");
    var usb=new UsbLink(0,new string('a',64));
    usb.SetKey("localfixture",fakeKey);
    string bearer="Bearer "+fakeKey;
    Expect(usb.Authorize("GET","/api/config","",bearer)==UsbLink.Access.Allowed,"config authorized");
    Expect(usb.Authorize("GET","/api/state","",bearer)==UsbLink.Access.Allowed,"state authorized");
    Expect(usb.Authorize("GET","/api/state","","Bearer invalid")==UsbLink.Access.Unauthorized,"reject bad key");
    Expect(usb.Authorize("GET","/api/config","http://fixture.invalid",bearer)==UsbLink.Access.Forbidden,"reject browser origin");
    Expect(usb.Authorize("GET","/api/settings","",bearer)==UsbLink.Access.Forbidden,"deny settings via USB");
    var c=ConfigStore.Normalize(new AgentConfig {
        Display=new DisplayConfig{HomeScreen=true,KeepAwake=true,OpenOnConnect=true,Standby="power",Language="zh-Hans"},
        Night=new NightConfig{Enabled=false},Pages=[new PageConfig{Template="home"},new PageConfig{Template="system"}]
    });
    Expect(!c.Display.HomeScreen&&!c.Display.KeepAwake&&!c.Display.OpenOnConnect&&c.Display.Standby=="off"&&!c.Updates.Auto,"device and update defaults");
    Expect(c.Pages.Count==2 && c.Pages.Sum(p=>p.Widgets?.Count??0)==10,"expanded home and system templates");
    Expect(AppPaths.Version=="0.11.3" && AppPaths.AppName=="PhoneBox-WV66","release and app directory");
    Expect(AppPaths.Resource("www/index.html")!=null && AppPaths.Resource("settings.html")!=null,"panel preview and settings resources");
    Expect(new System.Resources.ResourceManager("PhoneBox.Agent.TrayStrings",typeof(UsbLink).Assembly).GetString("settings",CultureInfo.InvariantCulture)!=null,"tray resources");
    File.WriteAllText("results/agent-config.json",JsonSerializer.Serialize(new {version="1",config=c.ToPublic("X08C")},JsonSerializerOptions.Web));
    File.WriteAllLines("results/usb-check.txt",passed.Select(s=>"PASS "+s));
    return 0;
} catch(Exception e){
    File.WriteAllText("results/usb-check.txt",e.ToString());return 1;
}
