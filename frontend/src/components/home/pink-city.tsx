/** A Jaipur route poster. Repeated balconies and wheels share SVG geometry. */
export function PinkCity() {
  return (
    <svg className="pink-city" viewBox="0 0 800 420" aria-hidden="true">
      <defs>
        <clipPath id="skyline">
          <path d="M0 382Q127 354 115 209L107 0H740L742 150Q744 320 800 382Q770 411 400 411T0 382Z"/>
        </clipPath>
        <g id="balcony">
          <path fill="#ce5c46" d="M0 10Q0 0 16 -4Q32 0 32 10V58H0Z"/>
          <path fill="#ff9770" d="M2 10Q2 0 16 -4Q30 0 30 10V55H2Z"/>
          <path fill="#ffdf9b" d="M0 8H32V11H0ZM1 44H31V47H1ZM6 40V24Q6 19 16 15Q26 19 26 24V40Z"/>
          <path fill="#a7463f" d="M9 39V27Q8 23 16 19Q24 23 23 27V39Z"/>
          <path stroke="#ffd695" strokeWidth="2" d="M16 -10V0M16 23V39M8 31H23M4 51H28" strokeDasharray="30 0 16 0 15 0 2 2"/>
        </g>
        <g id="tower">
          <path fill="#e16a4d" d="M-24 13Q-26 -5 0 -21Q26 -5 24 13V180H-24Z"/>
          <path fill="#ffba7c" d="M-30 10H30L24 16H-24ZM-2 -32H2V-18H-2Z"/>
          {[18,74,130].map(y => <use key={y} href="#balcony" x="-16" y={y}/>)}
        </g>
        <g id="tree">
          <path fill="#125d53" d="M0 0Q-10 -80 7 -142Q-2 -78 10 0Z"/>
          {[-100,-66,-28,12,55,96,132].map((angle,i)=>
            <path key={angle} transform={`translate(6 -136) rotate(${angle})`} fill={i%2 ? "#137469":"#07504c"}
              d="M0 3Q-23 -37 10 -66L8 -48L13 -52L10 -31L14 -35L3 2Z"/>)}
        </g>
        <g id="wheel">
          <circle r="25" fill="#102d32"/><circle r="15" fill="#6b9690"/>
          <circle r="11" fill="#ffe6aa"/><circle r="6" fill="#153f43"/>
          <path d="M0 -9V-4M0 4V9M-9 0H-4M4 0H9" stroke="#153f43" strokeWidth="3"/>
        </g>
      </defs>
      <g className="city-sun">
        <circle fill="#ffc048" cx="304" cy="175" r="114"/>
        <circle fill="none" stroke="currentColor" strokeOpacity=".14" cx="304" cy="175" r="126"/>
        <g className="night-sky" fill="#fff4bf">
          <circle cx="304" cy="175" r="114"/>
          {[ [78,84], [201,35], [420,44], [597,110], [727,101], [528,17], [266,18] ].map(([x,y]) =>
            <path key={x} transform={`translate(${x} ${y})`} d="M0 -9L2 -2L7 0L2 2L0 9L-2 2L-7 0L-2 -2Z"/>
          )}
        </g>
      </g>
      <path className="city-clouds" fill="#fffaf0" d="M54 133q4 -11 34 -11q17 -27 54 -12q31 -6 40 11q39 0 50 12ZM560 64q14 -9 40 -9q24 -27 53 -8q22 -4 39 9l45 8Z"/>
      <path className="city-birds" stroke="currentColor" fill="none" strokeWidth="3" strokeLinecap="round" d="M149 78q10 -4 18 5q5 -10 17 -11m6 -20q7 -1 12 5q2 -8 11 -9m177 40q6 -3 12 3q4 -8 11 -8"/>
      <g className="skyline" clipPath="url(#skyline)">
      <path fill="#f7b77d" d="M-60 334Q123 260 178 218T344 172T586 201L800 113V372H-60Z"/>
      <path fill="#ef9466" d="M-30 360L160 230H190V216H228V227H267V198H300V229H705V157H760V131H800V380Z"/>
      <g className="palace">
        {Array.from({length:11},(_,i)=>{
          const y = 67 + Math.abs(5-i)*20;
          return <g key={i} transform={`translate(${342+i*32} ${y})`}>
            <rect width="32" height="185" fill="#d16451"/>
            {[0,56,112,168].map(row=><use key={row} href="#balcony" y={row}/>)}
          </g>
        })}
        <use href="#tower" x="518" y="64"/>
        <use href="#tower" x="324" y="150"/>
        <use href="#tower" x="710" y="150"/>
      </g>
      <path fill="#47917b" d="M0 353Q24 309 50 324Q89 266 158 293Q220 216 278 270L600 310Q662 214 720 242Q777 167 842 224V382H0Z"/>
      <path fill="#0d534b" d="M-120 382Q12 356 89 364Q102 330 160 332Q182 279 255 305L561 320Q613 242 680 300Q758 252 795 267L960 383Z"/>
      <path fill="#317667" d="M-110 378H960V430H-110Z"/>
      <path fill="#ffda8a" d="M10 385H104L89 388H-7ZM622 391H714L740 396H640Z"/>
      </g>
      <use href="#tree" transform="translate(666 321) rotate(10) scale(1.18)"/>
      <use href="#tree" transform="translate(159 335) rotate(-12) scale(.84)"/>
      <g className="city-coach">
        <ellipse cx="400" cy="379" rx="225" ry="8" fill="#133f3d"/>
        <path fill="#123c3d" d="M201 315H585V365H201Z"/>
        <path fill="#fff2cb" d="M193 349V224Q193 197 223 197H534Q564 197 577 238L599 299V347Z"/>
        <path fill="#143f47" d="M194 287V229Q196 214 211 214H541Q559 214 568 233L596 291Z"/>
        {Array.from({length:8},(_,i)=>
          <g key={i} transform={`translate(${202+i*39} 222)`}>
            <rect width="33" height="58" rx="4" fill="#33787a"/>
            <path fill="#154c55" d="M0 58V39Q4 31 10 38L15 46H24L30 58Z"/>
            <path fill="#75b5a2" d="M0 0H24L0 27Z"/>
          </g>
        )}
        <path fill="#357c7d" d="M526 225H552L579 281H526Z"/>
        <path fill="#75b5a2" d="M526 225H552L526 261Z"/>
        <path fill="#038578" d="M193 295H598V353H193Z"/>
        <path fill="#07605c" d="M193 335H598V352H193Z"/>
        <path fill="#ffba31" d="M193 295H358Q399 295 436 317Q462 334 502 335H455Q421 335 385 317Q355 303 316 303H193Z"/>
        <path fill="#ff7747" d="M193 303H316Q355 303 385 317Q421 335 455 335H413Q390 335 348 319Q320 311 279 311H193Z"/>
        <path stroke="#163e45" strokeWidth="5" fill="none" d="M561 227H606V248M259 203V186H457V203M290 186V202M428 186V202"/>
        <g className="luggage">
          <path d="M319 158v-6h23v6m49 11v-7h18v7" stroke="#153f43" strokeWidth="4" fill="none"/>
          <rect x="293" y="157" width="76" height="27" rx="6" fill="#e85d37"/>
          <path d="M307 157v27m48-27v27" stroke="#8c3d2f" strokeWidth="6"/>
          <rect x="375" y="168" width="49" height="16" rx="5" fill="#ffb839"/>
          <path d="M385 168v16m28-16v16" stroke="#af671e" strokeWidth="4"/>
        </g>
        <path className="night-sky" d="M599 317L721 347L712 370L599 327Z" fill="#fff2a4" opacity=".32"/>
        <rect x="600" y="243" width="13" height="22" rx="5" fill="#143d43"/>
        <rect x="578" y="317" width="21" height="10" rx="4" fill="#ffeda0"/>
        <rect x="190" y="313" width="9" height="15" fill="#ff794a"/>
        {[267,519].map(x =>
          <g key={x} transform={`translate(${x} 354)`}>
            <g className="road-wheel"><g className="city-wheel"><use href="#wheel"/></g></g>
          </g>
        )}
      </g>
    </svg>
  );
}
