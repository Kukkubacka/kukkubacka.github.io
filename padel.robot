*** Settings ***
Documentation       Padel App: Americano and Mexicano tournaments with a random number of players and random names.
...                 Scores are selected with the score picker for one pair per match (the app fills in
...                 the other pair). Every match is logged as
...                 "Round:number      point  player 1 / player 2   -  player 3 / player 4    point"
...                 and the rows are saved to a list. All tests run in the same browser window; after
...                 a tournament has ended, "New tournament" is pressed.
Library             SeleniumLibrary
Library             Collections
Library             String
Suite Setup         Open Padel App
Suite Teardown      Close Browser
Test Teardown       Run Keyword If Test Failed    Reset App


*** Variables ***
${BROWSER}              chrome
${APP_FILE}             ${CURDIR}${/}index.html
${TIMEOUT}              5s
${STORAGE_KEY}          americano-app-v1
@{PLAYER_COUNTS}        ${4}    ${8}    ${12}    ${16}
@{NAMES}                Juhani    Mikael    Antti     Ville     Juho      Pekka
...                     Oskari    Eero      Matti     Timo      Jari      Kari
...                     Laura     Maria     Anna      Emilia    Sofia     Aino
...                     Sanni     Elina     Helmi     Venla     Iida      Kaisa

# Locators
${POINTS_INPUT}         id:points
${GENERATE_BUTTON}      xpath://button[@data-action='start']
${NEXT_ROUND_BUTTON}    id:next-round
${CONTINUE_BUTTON}      id:continue
${START_FINAL_BUTTON}   id:start-final
${END_BUTTON}           id:end-tournament
${NEW_TOURNAMENT}       xpath://header//button[@data-action='new']
${SCORE_PICKER}         id:score-modal
${MATCH_ROWS}           //div[contains(@class,'round-block')]//table[contains(@class,'match-table')]/tbody/tr
${STANDINGS_ROWS}       //table[contains(@class,'standings')]/tbody/tr
${ROUND_BLOCKS}         //div[contains(@class,'round-block')]
${CANCEL_SCORING}       css:[data-action="cancel-scoring"]
${LANG_TOGGLE}          id:lang-toggle
${LANG_LIST}            id:lang-list
${LANG_CURRENT}         id:lang-current

# Texts per language for the language test
@{LANGUAGES}            fi    sv    en
&{TXT_NEW}              fi=Uusi turnaus           sv=Ny turnering          en=New tournament
&{TXT_GENERATE}         fi=Luo otteluohjelma      sv=Skapa spelschema      en=Generate schedule
&{TXT_STANDINGS}        fi=Sarjataulukko          sv=Tabell                en=Standings
&{TXT_PLAYER}           fi=Pelaaja                sv=Spelare               en=Player
&{TXT_COURT}            fi=Kenttä                 sv=Bana                  en=Court
&{TXT_CONFIRM_NEW}      fi=Aloitetaanko uusi turnaus?    sv=Starta en ny turnering?    en=Start a new tournament?


*** Test Cases ***
Americano Tournament With Final
    Play Tournament    americano    final=${TRUE}

Americano Tournament Without Final
    Play Tournament    americano    final=${FALSE}

Americano Tournament With 1 To 3 Extra Rounds And Final
    ${extra}=    Evaluate    random.randint(1, 3)    modules=random
    Play Tournament    americano    final=${TRUE}    extra_rounds=${extra}

Americano Tournament Rounds In Random Order With Final
    [Tags]    demo
    Play Tournament    americano    final=${TRUE}    random_order=${TRUE}

Americano Cancel Scoring Of Wrong Round
    [Documentation]    A score is entered in a wrong round, which locks the other rounds. "Cancel scoring"
    ...    is shown only in that round; dismissing its confirmation keeps the score, accepting it
    ...    clears the round and unlocks the other rounds. Round 1 is then played and the tournament ended.
    Play Tournament With Cancelled Round    americano

Single Round View Shows The Ongoing Round
    [Documentation]    After scoring an out-of-order round in the all-rounds view, switching to one
    ...    round keeps the ongoing round visible instead of showing the first unplayed round.
    ${names}=    Evaluate    random.sample($NAMES, 8)    modules=random
    ${points}=    Set Up Tournament    americano    ${8}    ${names}
    Click Button    css:button[data-action="toggle-all"]
    ${round_count}=    Get Element Count    ${ROUND_BLOCKS}
    Should Be Equal As Integers    ${round_count}    7
    Select Score    css:input.score[data-r="1"][data-m="0"][data-s="a"]    1
    Element Should Be Visible    css:.round-block[data-round="1"] [data-action="cancel-scoring"]
    Click Button    css:button[data-action="toggle-all"]
    ${round_count}=    Get Element Count    ${ROUND_BLOCKS}
    Should Be Equal As Integers    ${round_count}    1
    Page Should Contain Element    css:.round-block[data-round="1"]
    Page Should Not Contain Element    css:.round-block[data-round="0"]
    Element Attribute Value Should Be    css:#round-nav .chip.selected    data-r    1
    Start New Tournament

Mexicano Tournament With Final
    Play Tournament    mexicano    final=${TRUE}

Mexicano Tournament Without Final
    Play Tournament    mexicano    final=${FALSE}

Mexicano Tournament With 1 To 3 Extra Rounds And Final
    ${extra}=    Evaluate    random.randint(1, 3)    modules=random
    Play Tournament    mexicano    final=${TRUE}    extra_rounds=${extra}

Mexicano Cancel Scoring Of Started Round
    [Documentation]    Mexicano rounds can only be scored in order, so the round after round 1 is
    ...    started and cancelled: its scores are cleared, the standings return to round 1 only and the
    ...    round is paired from the standings again. The round is then played and the tournament ended.
    Play Tournament With Cancelled Round    mexicano

Language Selection
    [Documentation]    The language menu (top right) switches the app between FI, SV and EN; the choice
    ...    survives a page reload. Default player names follow the language, typed names stay.
    Check Language Menu
    Check Language Of Tournament




*** Keywords ***
Play Tournament
    [Documentation]    MODE americano or mexicano. Random number of players (4, 8, 12 or 16) with
    ...    random names. Plays the n-1 rounds (in order, or in random order - Americano only), then
    ...    EXTRA_ROUNDS extra rounds and the final when FINAL. In Mexicano every round (and the final)
    ...    is checked to be paired from the standings before its first score. Ends the tournament,
    ...    checks the results and presses New tournament.
    [Arguments]    ${mode}    ${final}    ${extra_rounds}=${0}    ${random_order}=${FALSE}
    ${mexicano}=    Evaluate    $mode == 'mexicano'
    IF    ${mexicano} and ${random_order}
        Fail    Mexicano rounds are paired from the standings and must be played in order
    END
    ${players}=    Evaluate    random.choice($PLAYER_COUNTS)    modules=random
    ${names}=    Evaluate    random.sample($NAMES, ${players})    modules=random
    ${rounds}=    Evaluate    ${players} - 1
    Set Test Documentation
    ...    Mode: ${mode}, players: ${players}, extra rounds: ${extra_rounds}, final: ${final}, random order: ${random_order}
    Log Many    Players:    @{names}

    ${points}=    Set Up Tournament    ${mode}    ${players}    ${names}

    ${rows}=    Create List
    IF    ${random_order}
        ${order}=    Evaluate    random.sample(range(${rounds}), ${rounds})    modules=random
        Log    Round order: ${{ [r + 1 for r in $order] }}
        FOR    ${r}    IN    @{order}
            Show Round    ${r}
            Play Round    ${r}    Round:${r + 1}    ${points}    ${rows}
        END
    ELSE
        FOR    ${r}    IN RANGE    ${rounds}
            IF    ${mexicano}    Verify Pairings Follow Standings
            Play Round    ${r}    Round:${r + 1}    ${points}    ${rows}
            IF    ${r} < ${rounds} - 1
                Click Button    ${NEXT_ROUND_BUTTON}
                Wait Until Page Contains Element    css:input.score[data-r="${r + 1}"]
            END
        END
    END

    FOR    ${e}    IN RANGE    ${extra_rounds}
        ${r}=    Evaluate    ${rounds} + ${e}
        IF    ${e} == 0
            Click Button    ${CONTINUE_BUTTON}
        ELSE
            Click Button    ${NEXT_ROUND_BUTTON}
        END
        Wait Until Page Contains Element    css:input.score[data-r="${r}"]
        IF    ${mexicano}    Verify Pairings Follow Standings
        Play Round    ${r}    Round:${r + 1}    ${points}    ${rows}
    END

    IF    ${final}
        ${r}=    Evaluate    ${rounds} + ${extra_rounds}
        Wait Until Element Is Enabled    ${START_FINAL_BUTTON}
        Click Button    ${START_FINAL_BUTTON}
        Wait Until Page Contains Element    css:input.score[data-r="${r}"]
        Verify Pairings Follow Standings
        Play Round    ${r}    Round:Final    ${points}    ${rows}
    END

    Log Many    @{rows}
    ${total_rounds}=    Evaluate    ${rounds} + ${extra_rounds} + (1 if ${final} else 0)
    ${expected_rows}=    Evaluate    ${total_rounds} * (${players} // 4)
    Length Should Be    ${rows}    ${expected_rows}

    End Tournament
    Check Results    ${players}    ${points}    ${total_rounds}    ${names}
    ${games}=    Read Played Games
    Verify Every Player Plays Once Per Round    ${games}    ${names}
    IF    not ${mexicano}
        Verify Every Player Partners Every Other Player Once    ${games}    ${players}
        Verify Every Player Meets Every Opponent Twice    ${games}    ${players}
    END
    Start New Tournament

Play Tournament With Cancelled Round
    [Documentation]    8, 12 or 16 players (a 4-player round has one match, so its first score
    ...    completes it). Americano: scoring is started by mistake in a random round other than round 1.
    ...    Mexicano: round 1 is played and round 2 started (Mexicano rounds are scored in order).
    ...    The started round is cancelled (first dismissed, then accepted), then a round is completed,
    ...    the tournament ended and New tournament pressed.
    [Arguments]    ${mode}
    ${mexicano}=    Evaluate    $mode == 'mexicano'
    ${players}=    Evaluate    random.choice([8, 12, 16])    modules=random
    ${names}=    Evaluate    random.sample($NAMES, ${players})    modules=random
    ${points}=    Set Up Tournament    ${mode}    ${players}    ${names}
    ${rows}=    Create List
    Page Should Not Contain Element    ${CANCEL_SCORING}    message=Cancel scoring shown before any score

    IF    ${mexicano}
        Verify Pairings Follow Standings
        Play Round    ${0}    Round:1    ${points}    ${rows}
        Click Button    ${NEXT_ROUND_BUTTON}
        Wait Until Page Contains Element    css:input.score[data-r="1"]
        Verify Round Is Locked    ${2}
        ${round}=    Set Variable    ${1}
        ${rounds_played}=    Set Variable    ${1}
    ELSE
        ${round}=    Evaluate    random.randint(1, ${players} - 2)    modules=random
        ${rounds_played}=    Set Variable    ${0}
    END
    Set Test Documentation    Mode: ${mode}, players: ${players}, scoring started and cancelled in Round ${round + 1}

    ${score}=    Start Scoring Round    ${round}    ${points}
    IF    ${mexicano}
        Page Should Not Contain    Pairings from the standings
    ELSE
        Verify Other Round Is Locked By Scoring    ${0}    ${round}
    END
    Dismiss Cancel Scoring    ${round}    ${score}
    Accept Cancel Scoring    ${round}
    Standings Points Should Total    ${{ ${rounds_played} * (${players} // 4) * 2 * ${points} }}

    # Mexicano: the cancelled round is paired from the standings again and is played next.
    # Americano: the other rounds are unlocked again; round 1 is played.
    IF    ${mexicano}
        Page Should Contain    Pairings from the standings
        Verify Pairings Follow Standings
        ${next}=    Set Variable    ${round}
    ELSE
        Show Round    ${0}
        Element Should Be Enabled    css:input.score[data-r="0"][data-m="0"][data-s="a"]
        ${next}=    Set Variable    ${0}
    END
    Play Round    ${next}    Round:${next + 1}    ${points}    ${rows}
    Page Should Not Contain Element    ${CANCEL_SCORING}    message=Cancel scoring shown in a completed round
    Log Many    @{rows}
    End Tournament
    Check Results    ${players}    ${points}    ${rounds_played + 1}    ${names}
    Start New Tournament

Start Scoring Round
    [Documentation]    Enters a random score in the first match of round ${round} (0-based) and checks
    ...    that "Cancel scoring" appears. Returns the score.
    [Arguments]    ${round}    ${points}
    Show Round    ${round}
    ${score}=    Evaluate    random.randint(0, ${points})    modules=random
    Select Score    css:input.score[data-r="${round}"][data-m="0"][data-s="a"]    ${score}
    Wait Until Element Is Visible    ${CANCEL_SCORING}
    RETURN    ${score}

Verify Round Is Locked
    [Documentation]    Round ${round} (0-based) cannot be scored and has no "Cancel scoring".
    ...    The current round is shown again afterwards.
    [Arguments]    ${round}
    ${current}=    Execute Javascript    return +document.querySelector('#round-nav .chip.selected').dataset.r;
    Show Round    ${round}
    Element Should Be Disabled    css:input.score[data-r="${round}"][data-m="0"][data-s="a"]
    Page Should Not Contain Element    ${CANCEL_SCORING}    message=Cancel scoring shown in a round not being scored
    Show Round    ${current}

Verify Other Round Is Locked By Scoring
    [Documentation]    While ${scored} is being scored, round ${round} is locked and links back to it.
    [Arguments]    ${round}    ${scored}
    Click Button    css:button[data-action="toggle-all"]
    Page Should Contain    Round ${scored + 1} is being scored
    Element Should Be Disabled    css:.round-block[data-round="${round}"] input.score[data-m="0"][data-s="a"]
    Page Should Not Contain Element
    ...    css:.round-block[data-round="${round}"] [data-action="cancel-scoring"]
    Click Button    css:button[data-action="toggle-all"]
    Show Round    ${scored}

Dismiss Cancel Scoring
    [Documentation]    Says no to the confirmation: the score and the button stay.
    [Arguments]    ${round}    ${score}
    Show Round    ${round}
    Click Button    ${CANCEL_SCORING}
    ${question}=    Handle Alert    DISMISS
    Should Be Equal    ${question}
    ...    Cancel scoring Round ${round + 1}? All scores entered in this round will be cleared.
    Textfield Value Should Be    css:input.score[data-r="${round}"][data-m="0"][data-s="a"]    ${score}
    Element Should Be Visible    ${CANCEL_SCORING}

Accept Cancel Scoring
    [Documentation]    Says yes to the confirmation: the round's scores are cleared and the button goes away.
    [Arguments]    ${round}
    Show Round    ${round}
    Click Button    ${CANCEL_SCORING}
    Handle Alert    ACCEPT
    Wait Until Page Does Not Contain Element    ${CANCEL_SCORING}
    Round Scores Should Be Empty    ${round}

Set Up Tournament
    [Documentation]    Fills in the setup page (mode, players, names), starts the tournament, checks
    ...    the mode badge and theme, and returns the points per match.
    [Arguments]    ${mode}    ${players}    ${names}
    Click Button    xpath://button[@data-action='mode' and @data-mode='${mode}']
    Wait Until Element Is Visible    xpath://button[@data-action='mode' and @data-mode='${mode}' and contains(@class,'active')]
    Select Number Of Players    ${players}
    Enter Player Names    ${names}
    ${points}=    Get Value    ${POINTS_INPUT}
    ${points}=    Convert To Integer    ${points}
    Generate Schedule
    # The badge is shown in capitals by CSS, so compare case-insensitively.
    Element Text Should Be    css:#tournament-title .mode-badge    ${mode}    ignore_case=${TRUE}
    ${red}=    Execute Javascript    return document.body.classList.contains('mode-mexicano');
    Should Be Equal    ${red}    ${{ $mode == 'mexicano' }}    msg=Mexicano theme is wrong for mode ${mode}
    RETURN    ${points}

Get Standings Names
    [Documentation]    Player names in standings order.
    ${cells}=    Get WebElements    xpath:${STANDINGS_ROWS}/td[2]
    ${names}=    Create List
    FOR    ${cell}    IN    @{cells}
        ${text}=    Get Text    ${cell}
        Append To List    ${names}    ${text}
    END
    RETURN    ${names}

Verify Pairings Follow Standings
    [Documentation]    Before the first score of a ranked round (Mexicano round or final round) with
    ...    the default pair selection 1 & 4 vs 2 & 3: court k plays standings places 4k+1 ... 4k+4,
    ...    4k+1 & 4k+4 against 4k+2 & 4k+3.
    ${standings}=    Get Standings Names
    ${match_count}=    Get Element Count    xpath:${MATCH_ROWS}
    FOR    ${m}    IN RANGE    ${match_count}
        ${row}=    Set Variable    xpath:(${MATCH_ROWS})[${m + 1}]
        ${pair_a}=    Get Pair Names    ${row}/td[contains(@class,'pair')][1]
        ${pair_b}=    Get Pair Names    ${row}/td[contains(@class,'pair')][2]
        ${expected_a}=    Evaluate    [$standings[4 * ${m}], $standings[4 * ${m} + 3]]
        ${expected_b}=    Evaluate    [$standings[4 * ${m} + 1], $standings[4 * ${m} + 2]]
        Lists Should Be Equal    ${pair_a}    ${expected_a}    msg=Court ${m + 1} left pair does not follow the standings
        Lists Should Be Equal    ${pair_b}    ${expected_b}    msg=Court ${m + 1} right pair does not follow the standings
    END
    Log    Pairings follow the standings: ${standings}

Verify Every Player Plays Once Per Round
    [Documentation]    In every played round each player appears in exactly one match.
    [Arguments]    ${games}    ${names}
    ${rounds}=    Evaluate    sorted({g.split('|')[0] for g in $games})
    FOR    ${round}    IN    @{rounds}
        ${in_round}=    Evaluate    [p for g in $games if g.split('|')[0] == '${round}' for p in g.split('|')[1:]]
        Lists Should Be Equal    ${in_round}    ${names}    ignore_order=${TRUE}
        ...    msg=${round}: not every player played exactly once
    END

Open Padel App
    ${url}=    Evaluate    pathlib.Path(r'''${APP_FILE}''').as_uri()    modules=pathlib
    Open Browser    ${url}    ${BROWSER}
    Set Window Size    1240    1024
    Set Selenium Timeout    ${TIMEOUT}
    Reset App

Reset App
    [Documentation]    Removes any saved tournament and shows the setup page.
    Execute Javascript    window.localStorage.clear();
    Reload Page
    Wait Until Element Is Visible    ${GENERATE_BUTTON}

Select Number Of Players
    [Arguments]    ${players}
    Click Button    xpath://button[@data-action='count' and @data-n='${players}']
    Wait Until Element Is Visible    xpath://button[@data-action='count' and @data-n='${players}' and contains(@class,'active')]

Enter Player Names
    [Arguments]    ${names}
    FOR    ${i}    ${name}    IN ENUMERATE    @{names}
        Input Text    css:input[data-player="${i}"]    ${name}
        Textfield Value Should Be    css:input[data-player="${i}"]    ${name}
    END

Generate Schedule
    [Documentation]    LANG: language of the app (fi, sv or en) for the confirmation question.
    [Arguments]    ${lang}=en
    # A saved tournament (after "New tournament") makes the app ask before replacing it.
    ${saved}=    Execute Javascript    return window.localStorage.getItem('${STORAGE_KEY}') !== null;
    Click Button    ${GENERATE_BUTTON}
    IF    ${saved}
        ${question}=    Handle Alert    ACCEPT
        Should Start With    ${question}    ${TXT_CONFIRM_NEW}[${lang}]
    END
    Wait Until Element Is Visible    xpath:${MATCH_ROWS}

Check Language Menu
    [Documentation]    English by default. On the setup page each language changes the texts and the
    ...    default name placeholders. The menu closes with Escape and with a click outside it.
    Language Should Be    en
    FOR    ${lang}    IN    @{LANGUAGES}
        Select Language    ${lang}
        Element Text Should Be    css:.setup h2    ${TXT_NEW}[${lang}]
        Element Text Should Be    ${GENERATE_BUTTON}    ${TXT_GENERATE}[${lang}]
        Element Attribute Value Should Be    css:input[data-player="0"]    placeholder    ${TXT_PLAYER}[${lang}] 1
        Element Attribute Value Should Be    css:input[data-court="0"]    placeholder    ${TXT_COURT}[${lang}] 1
    END
    Open Language Menu
    Press Keys    None    ESC
    Wait Until Element Is Not Visible    ${LANG_LIST}
    Open Language Menu
    Click Element    css:.setup h2
    Wait Until Element Is Not Visible    ${LANG_LIST}

Check Language Of Tournament
    [Documentation]    Starts an 8-player tournament in Finnish with one typed name. Switching to
    ...    Swedish renames the default players and keeps the typed name; the language survives a
    ...    reload. English is selected again and New tournament pressed.
    ${typed}=    Evaluate    random.choice($NAMES)    modules=random
    Select Language    fi
    Select Number Of Players    ${8}
    Input Text    css:input[data-player="0"]    ${typed}
    Generate Schedule    fi
    Tournament Texts Should Be In    fi    ${typed}
    Select Language    sv
    Tournament Texts Should Be In    sv    ${typed}
    Reload Page
    Wait Until Element Is Visible    xpath:${MATCH_ROWS}
    Language Should Be    sv
    Tournament Texts Should Be In    sv    ${typed}
    Select Language    en
    Tournament Texts Should Be In    en    ${typed}
    Start New Tournament

Tournament Texts Should Be In
    [Documentation]    Standings heading, court names and default player names are in LANG; the typed
    ...    name is unchanged and no default name of another language is left.
    [Arguments]    ${lang}    ${typed}
    Element Text Should Be    css:.standings-col h2    ${TXT_STANDINGS}[${lang}]
    ${names}=    Get Standings Names
    List Should Contain Value    ${names}    ${typed}
    FOR    ${i}    IN RANGE    2    9
        List Should Contain Value    ${names}    ${TXT_PLAYER}[${lang}] ${i}
    END
    FOR    ${other}    IN    @{LANGUAGES}
        IF    $other != $lang
            Page Should Not Contain    ${TXT_PLAYER}[${other}] 2
        END
    END
    Page Should Contain    ${TXT_COURT}[${lang}] 1

Open Language Menu
    Click Button    ${LANG_TOGGLE}
    Wait Until Element Is Visible    ${LANG_LIST}
    Element Attribute Value Should Be    ${LANG_TOGGLE}    aria-expanded    true

Select Language
    [Documentation]    Picks LANG (fi, sv or en) from the hamburger menu; the menu closes.
    [Arguments]    ${lang}
    Open Language Menu
    Click Button    css:#lang-list [data-lang="${lang}"]
    Wait Until Element Is Not Visible    ${LANG_LIST}
    Language Should Be    ${lang}

Language Should Be
    [Arguments]    ${lang}
    Element Text Should Be    ${LANG_CURRENT}    ${lang.upper()}
    ${html_lang}=    Execute Javascript    return document.documentElement.lang;
    Should Be Equal    ${html_lang}    ${lang}

Show Round
    [Documentation]    Opens round ${index} (0-based) from the round buttons.
    [Arguments]    ${index}
    Click Button    css:#round-nav [data-r="${index}"]
    Wait Until Page Contains Element    css:input.score[data-r="${index}"]

Play Round
    [Documentation]    Selects a random score for the left pair of every match with the score picker,
    ...    checks the right pair's score and appends one formatted row per match to ${rows}.
    [Arguments]    ${round_index}    ${label}    ${points}    ${rows}
    ${match_count}=    Get Element Count    xpath:${MATCH_ROWS}
    FOR    ${m}    IN RANGE    ${match_count}
        ${score_a}=    Evaluate    random.randint(0, ${points})    modules=random
        ${input_a}=    Set Variable    css:input.score[data-r="${round_index}"][data-m="${m}"][data-s="a"]
        ${input_b}=    Set Variable    css:input.score[data-r="${round_index}"][data-m="${m}"][data-s="b"]
        Select Score    ${input_a}    ${score_a}
        ${score_b}=    Get Value    ${input_b}
        Should Be Equal As Integers    ${score_b}    ${points - ${score_a}}
        ...    msg=The other pair's score was not filled in automatically
        ${row}=    Set Variable    xpath:(${MATCH_ROWS})[${m + 1}]
        ${pair_a}=    Get Pair Names    ${row}/td[contains(@class,'pair')][1]
        ${pair_b}=    Get Pair Names    ${row}/td[contains(@class,'pair')][2]
        ${line}=    Format Match Row    ${label}    ${score_a}    ${pair_a}    ${pair_b}    ${score_b}
        Log    ${line}
        Append To List    ${rows}    ${line}
    END
    # Every completed round can end the tournament.
    Wait Until Element Is Visible    ${END_BUTTON}

Select Score
    [Documentation]    Opens the score picker of a score field and clicks the score button.
    [Arguments]    ${input}    ${score}
    Click Element    ${input}
    Wait Until Element Is Visible    ${SCORE_PICKER}
    Click Button    css:#score-modal [data-pick="${score}"]
    Wait Until Page Does Not Contain Element    ${SCORE_PICKER}
    Textfield Value Should Be    ${input}    ${score}

Round Scores Should Be Empty
    [Arguments]    ${round_index}
    ${count}=    Get Element Count    css:input.score[data-r="${round_index}"]
    Should Be True    ${count} > 0
    FOR    ${i}    IN RANGE    ${count}
        ${value}=    Get Value    xpath:(//input[contains(@class,'score') and @data-r='${round_index}'])[${i + 1}]
        Should Be Empty    ${value}    msg=Round ${round_index + 1} still has a score
    END

Standings Points Should Total
    [Arguments]    ${expected}
    ${cells}=    Get WebElements    xpath:${STANDINGS_ROWS}/td[3]
    ${total}=    Set Variable    ${0}
    FOR    ${cell}    IN    @{cells}
        ${pts}=    Get Text    ${cell}
        ${total}=    Evaluate    ${total} + ${pts}
    END
    Should Be Equal As Integers    ${total}    ${expected}    msg=Standings still count the cancelled scores

Get Pair Names
    [Documentation]    Returns the two names of a pair cell ("Name 1 & Name 2") as a list.
    [Arguments]    ${locator}
    ${text}=    Get Text    ${locator}
    @{names}=    Evaluate    [n.strip() for n in $text.split('&')]
    RETURN    ${names}

Format Match Row
    [Arguments]    ${label}    ${score_a}    ${pair_a}    ${pair_b}    ${score_b}
    # "Round:1      15  Juhani / Laura   -  Pekka / Aino    17"
    ${line}=    Catenate    SEPARATOR=
    ...    ${label}    ${SPACE * 6}    ${score_a}    ${SPACE * 2}    ${pair_a}[0] / ${pair_a}[1]
    ...    ${SPACE * 3}-${SPACE * 2}    ${pair_b}[0] / ${pair_b}[1]    ${SPACE * 4}    ${score_b}
    RETURN    ${line}

End Tournament
    Click Button    ${END_BUTTON}
    Wait Until Page Contains    Final results

Check Results
    [Documentation]    Standings list every entered name, everybody played every round, the points
    ...    add up and the played games show every round. Takes a screenshot.
    [Arguments]    ${players}    ${points}    ${total_rounds}    ${names}
    ${count}=    Get Element Count    xpath:${STANDINGS_ROWS}
    Should Be Equal As Integers    ${count}    ${players}
    ${standings_names}=    Create List
    ${total_points}=    Set Variable    ${0}
    FOR    ${i}    IN RANGE    1    ${count + 1}
        ${row}=    Set Variable    xpath:(${STANDINGS_ROWS})[${i}]
        ${name}=    Get Text    ${row}/td[2]
        ${pts}=    Get Text    ${row}/td[3]
        ${played}=    Get Text    ${row}/td[4]
        Should Be Equal As Integers    ${played}    ${total_rounds}    msg=${name} has not played every round
        Append To List    ${standings_names}    ${name}
        ${total_points}=    Evaluate    ${total_points} + ${pts}
    END
    Lists Should Be Equal    ${standings_names}    ${names}    ignore_order=${TRUE}
    ${expected}=    Evaluate    ${total_rounds} * (${players} // 4) * 2 * ${points}
    Should Be Equal As Integers    ${total_points}    ${expected}    msg=Sum of standings points is wrong
    ${blocks}=    Get Element Count    xpath:${ROUND_BLOCKS}
    Should Be Equal As Integers    ${blocks}    ${total_rounds}    msg=Played games do not show every round
    Capture Page Screenshot    padel-results-{index}.png

Read Played Games
    [Documentation]    Reads the played games on the results page. Each game is returned as
    ...    "Round|Player A1|Player A2|Player B1|Player B2", e.g. "Round 3|Eero|Iida|Antti|Anna".
    ${games}=    Create List
    ${block_count}=    Get Element Count    xpath:${ROUND_BLOCKS}
    FOR    ${b}    IN RANGE    1    ${block_count + 1}
        ${block}=    Set Variable    (${ROUND_BLOCKS})[${b}]
        ${round}=    Get Text    xpath:${block}//h3
        ${rows}=    Set Variable    ${block}//table[contains(@class,'match-table')]/tbody/tr
        ${row_count}=    Get Element Count    xpath:${rows}
        FOR    ${i}    IN RANGE    1    ${row_count + 1}
            ${row}=    Set Variable    xpath:(${rows})[${i}]
            ${pair_a}=    Get Pair Names    ${row}/td[contains(@class,'pair')][1]
            ${pair_b}=    Get Pair Names    ${row}/td[contains(@class,'pair')][2]
            Append To List    ${games}    ${round}|${pair_a}[0]|${pair_a}[1]|${pair_b}[0]|${pair_b}[1]
        END
    END
    Log Many    Played games:    @{games}
    RETURN    ${games}

Get Scheduled Games
    [Documentation]    Games of the n-1 scheduled rounds ("Round 1" ... "Round n-1"). Extra rounds
    ...    (Round n, ...) repeat the schedule and the final is paired from the standings, so both
    ...    are left out.
    [Arguments]    ${games}    ${players}
    ${scheduled}=    Create List
    FOR    ${game}    IN    @{games}
        ${round}=    Fetch From Left    ${game}    |
        ${number}=    Evaluate    int($round.split()[1]) if $round.startswith('Round ') else 0
        IF    0 < ${number} < ${players}
            Append To List    ${scheduled}    ${game}
        END
    END
    ${expected}=    Evaluate    (${players} - 1) * (${players} // 4)
    Length Should Be    ${scheduled}    ${expected}    msg=Not every scheduled game was found
    RETURN    ${scheduled}

Pair Key
    [Documentation]    Order-independent key of two players, e.g. "Anna + Eero".
    [Arguments]    ${p1}    ${p2}
    ${key}=    Evaluate    ' + '.join(sorted([$p1, $p2]))
    RETURN    ${key}

Verify Every Player Partners Every Other Player Once
    [Documentation]    In the scheduled rounds every two players are partners exactly once.
    [Arguments]    ${games}    ${players}
    ${scheduled}=    Get Scheduled Games    ${games}    ${players}
    ${partners}=    Create Dictionary
    FOR    ${game}    IN    @{scheduled}
        @{f}=    Split String    ${game}    |
        FOR    ${p1}    ${p2}    IN    ${f}[1]    ${f}[2]    ${f}[3]    ${f}[4]
            ${key}=    Pair Key    ${p1}    ${p2}
            Dictionary Should Not Contain Key    ${partners}    ${key}
            ...    msg=${key} are partners more than once (${f}[0])
            Set To Dictionary    ${partners}    ${key}=${f}[0]
        END
    END
    ${expected}=    Evaluate    ${players} * (${players} - 1) // 2
    Length Should Be    ${partners}    ${expected}    msg=Some players were never partners
    Log Many    Partners (each pair exactly once):    @{partners.keys()}

Verify Every Player Meets Every Opponent Twice
    [Documentation]    In the scheduled rounds every two players are opponents exactly twice.
    [Arguments]    ${games}    ${players}
    ${scheduled}=    Get Scheduled Games    ${games}    ${players}
    ${opponents}=    Create Dictionary
    FOR    ${game}    IN    @{scheduled}
        @{f}=    Split String    ${game}    |
        FOR    ${a}    IN    ${f}[1]    ${f}[2]
            FOR    ${b}    IN    ${f}[3]    ${f}[4]
                ${key}=    Pair Key    ${a}    ${b}
                ${count}=    Get From Dictionary    ${opponents}    ${key}    default=${0}
                Set To Dictionary    ${opponents}    ${key}=${count + 1}
            END
        END
    END
    ${expected}=    Evaluate    ${players} * (${players} - 1) // 2
    Length Should Be    ${opponents}    ${expected}    msg=Some players never met as opponents
    FOR    ${key}    ${count}    IN    &{opponents}
        Should Be Equal As Integers    ${count}    2    msg=${key} met ${count} times as opponents, expected 2
    END
    Log Many    Opponents (each pair exactly twice):    @{opponents.keys()}

Start New Tournament
    Click Button    ${NEW_TOURNAMENT}
    Wait Until Element Is Visible    ${GENERATE_BUTTON}
    Page Should Contain    New tournament
