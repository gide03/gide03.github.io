---
title: Building soccer robots at university
date: 2026-12-29
summary: From 2016 to 2019 I helped build the soccer robots of R2C, the robotics team of SWCU: the ball handler, the kicker, the vision, and at times the positioning and strategy.
stack: C++, OpenCV, Python, STM32F103
---

At Satya Wacana Christian University (SWCU) I was part of **R2C**, the robotics team, from 2016 to 2019. Our robots played soccer on wheels, in the middle-size class: they find the ball, take it along, and shoot at the goal by themselves.

In 2017 we took them to the Kontes Robot Indonesia (KRI), the national robot contest, at UPI in Bandung, and came **second in the country**.

![The R2C team at KRI 2017](team.jpg)

Before that came the regional round, in May 2017. We finished third there and won the prize for the best design.

![The two trophies of the regional round, KRI 2017](trophies.jpg)

## What I worked on

We were short of money, time and people, so everyone helped where help was needed. I worked on the electrical side, the mechanical side and the software. My main parts were:

- the **ball handler**
- the **ball kicker**
- the **machine vision**

At times I also worked on the **strategy** and the **positioning**.

![In the pit, getting the robot ready for a match](pit.jpg)

I didn't use a framework such as ROS. I wasn't familiar with it at the time, so I built things from scratch.

## The ball handler: the hardest part

The ball handler holds the ball with wheels, each driven by its own motor. The ball has to stay with the robot while it drives, turns and brakes, and the only thing we controlled was the speed of each wheel. So we tuned it by trial and error: change a speed, drive, watch the ball roll away, and try again. Many times.

![A trial in our lab, 2018: the robot takes the ball along](trial.mp4)

## The kicker: 400 volts

The kicker is a solenoid, fed by a high-voltage capacitor. A battery can't deliver enough power for a good kick at once, so a circuit pumps the capacitor up to about **400 V**, and the kick releases that energy in one go. The voltage is that high because the energy in a capacitor grows with the square of its voltage: twice the voltage gives four times the energy.

## Motors and vision

I made the motor controller a module of its own, on an STM32F103. That kept the motors apart from the vision and the positioning, so each side could be built and changed without touching the other.

![The 360° camera: a curved mirror above a lens that looks up](camera-360-tall.jpg)
![The base from above: four motors for driving, and three small wheels for the encoders. The mechanical work is by my friend Johandi](motor-base-tall.jpg)

For the vision I used OpenCV in C++. It detected the **lines** of the field, the **goals**, and the **opponents**, which I recognised by the colour of their number, cyan or magenta. The program kept only the pixels with the colour of the object, found the blob that was left, and turned its place in the picture into a coordinate relative to the robot. There was no neural network in it. The weakness of a colour filter is the light: the same object has a different colour in the shade. So we calibrated the colours again at the field.

![Calibrating the ball: the view of the 360° camera, and on the right the pixels that pass the filter](calibrate-ball-wide.jpg)
![Calibrating the goal: only the white frame should be left](calibrate-goal-wide.jpg)

> Yes, some of these photos are blurry, even after some sharpening. In those days I would rather buy components than a phone with a good camera. They are only quick shots, taken in between at the contest. 😅

## Strategy with states and buttons

We were students, and for decisions we didn't know methods such as dynamic programming or probabilistic programming yet. We used what we understood: strategies built from **states**. In each state the robot does one thing, until something happens that moves it to the next state.

We made several strategies, for the striker and for the back robot. Buttons on the robot chose which one to play.

![The panel of the robot: the power switches, and general-purpose buttons to reset the robot, change the strategy, and more](panel.jpg)

## Where is the robot?

Positioning means that the robot knows, at every moment, where it is on the field and which way it is facing. The encoders on the DC motors gave a smooth position that slowly drifted away. The camera saw the lines and the goals, which have a fixed place, but it was slower and noisy. I combined the two with a **particle filter**, written from scratch, and used Python to analyse the data.

![Still learning in 2020: a simulated lidar scans the lines of the field, as practice for the particle filter](lidar.mp4)

I admire this technique to this day. So I gave it a page of its own, with a 3D simulation and the story of how I struggled with it: [see the particle filter at work](../particle-filter/).

## What I took with me

My time as a robotics researcher had hard days and happy days, and there was a lot to learn from both. I think success starts with the initiative of each person, and with good communication in the team.

Sharing what I had learned gave me more satisfaction than winning did. When I share my experience with others, their win is my win too.
