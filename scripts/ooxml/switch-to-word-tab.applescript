tell application "Safari"
    activate
    set wordWin to missing value
    set wordTab to missing value
    repeat with w in every window
        repeat with t in every tab of w
            if (URL of t) contains "word.cloud.microsoft" then
                set wordWin to w
                set wordTab to t
                exit repeat
            end if
        end repeat
        if wordTab is not missing value then exit repeat
    end repeat
    if wordTab is not missing value then
        set index of wordWin to 1
        set current tab of wordWin to wordTab
        return "switched-to-word-online"
    else
        return "word-online-not-found"
    end if
end tell
